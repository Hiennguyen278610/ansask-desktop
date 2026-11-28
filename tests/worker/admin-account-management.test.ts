import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../../web-worker/index';
import { hashPassword } from '../../web-worker/password';

const ORIGIN = 'https://localhost:8787';

class SqlitePrepared {
  private values: SQLInputValue[] = [];
  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
  ) {}

  bind(...values: unknown[]) {
    this.values = values.map((v) => (v === undefined ? null : (v as SQLInputValue)));
    return this;
  }

  async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
    const row = this.db.prepare(this.sql).get(...this.values) as Record<string, unknown> | undefined;
    if (!row) return null;
    return (column ? row[column] : row) as T;
  }

  async all<T = Record<string, unknown>>(): Promise<{ results: T[] }> {
    const results = this.db.prepare(this.sql).all(...this.values) as T[];
    return { results };
  }

  async run(): Promise<{ meta: { changes: number } }> {
    const res = this.db.prepare(this.sql).run(...this.values);
    return { meta: { changes: Number(res.changes) } };
  }

  executeBatchItem() {
    const trimmed = this.sql.trimStart().toUpperCase();
    if (trimmed.startsWith('SELECT')) {
      const results = this.db.prepare(this.sql).all(...this.values);
      return { results, meta: { changes: 0 } };
    }
    const res = this.db.prepare(this.sql).run(...this.values);
    return { results: [], meta: { changes: Number(res.changes) } };
  }
}

function createWorkerHarness() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const migrationsDir = join(process.cwd(), 'web-worker', 'migrations');
  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of files) {
    sqlite.exec(readFileSync(join(migrationsDir, file), 'utf8'));
  }

  const d1 = {
    prepare(sql: string) {
      return new SqlitePrepared(sqlite, sql);
    },
    async batch(statements: SqlitePrepared[]) {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map((stmt) => stmt.executeBatchItem());
        sqlite.exec('COMMIT');
        return results;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
  } as unknown as D1Database;

  const env = {
    DB: d1,
    APP_ORIGIN: ORIGIN,
    ASSETS: { fetch: async () => new Response('ok') } as unknown as Fetcher,
  };

  async function req(path: string, method = 'GET', body?: unknown, cookieHeader?: string) {
    const headers: Record<string, string> = {};
    if (method !== 'GET' && method !== 'HEAD') headers.Origin = ORIGIN;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (cookieHeader) headers.Cookie = cookieHeader;
    const response = await worker.fetch(
      new Request(`${ORIGIN}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
    const setCookie = response.headers.get('set-cookie');
    const nextCookie = setCookie ? setCookie.split(';')[0] : undefined;
    const data = await response.json().catch(() => null);
    return { status: response.status, data, cookie: nextCookie };
  }

  async function seedUser(id: string, username: string, password: string, role: 'admin' | 'user') {
    const hash = await hashPassword(password);
    sqlite
      .prepare('INSERT INTO users (id, username, password_hash, role, active) VALUES (?, ?, ?, ?, 1)')
      .run(id, username, hash, role);
  }

  return { sqlite, req, seedUser };
}

describe('Admin account edit, password reset, and forced password change', () => {
  let harness: ReturnType<typeof createWorkerHarness>;
  let adminCookie: string;
  let memberCookie: string;

  beforeEach(async () => {
    harness = createWorkerHarness();
    await harness.seedUser('u-admin', 'admin', 'AdminStrongPassword123!', 'admin');
    await harness.seedUser('u-member', 'member1', 'MemberOldPassword123!', 'user');

    const adminLogin = await harness.req('/api/auth/login', 'POST', {
      username: 'admin',
      password: 'AdminStrongPassword123!',
    });
    expect(adminLogin.status).toBe(200);
    adminCookie = adminLogin.cookie!;

    const memberLogin = await harness.req('/api/auth/login', 'POST', {
      username: 'member1',
      password: 'MemberOldPassword123!',
    });
    expect(memberLogin.status).toBe(200);
    memberCookie = memberLogin.cookie!;
  });

  it('allows admin to edit username/email/role while enforcing uniqueness and keeping an active admin', async () => {
    const renamed = await harness.req(
      '/api/admin/users/u-member',
      'PATCH',
      { username: 'member_renamed', role: 'user', active: true, email: 'member@example.com' },
      adminCookie,
    );
    expect(renamed.status).toBe(200);

    const list = await harness.req('/api/admin/users', 'GET', undefined, adminCookie);
    expect(list.status).toBe(200);
    expect(list.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'u-member',
          username: 'member_renamed',
          email: 'member@example.com',
          mustChangePassword: 0,
        }),
      ]),
    );

    // Duplicate username rejected
    const dup = await harness.req(
      '/api/admin/users/u-member',
      'PATCH',
      { username: 'admin', role: 'user', active: true, email: 'member@example.com' },
      adminCookie,
    );
    expect(dup.status).toBe(409);

    // Cannot deactivate last active admin
    const disableLastAdmin = await harness.req(
      '/api/admin/users/u-admin',
      'PATCH',
      { username: 'admin', role: 'admin', active: false, email: null },
      adminCookie,
    );
    expect(disableLastAdmin.status).toBe(409);
  });

  it('resets a member password, revokes their sessions, and enforces forced password change on next login', async () => {
    // Admin cannot self-reset via admin endpoint
    const selfReset = await harness.req(
      '/api/admin/users/u-admin/reset-password',
      'POST',
      { password: 'TempAdminResetPassword123!', mustChangePassword: true },
      adminCookie,
    );
    expect(selfReset.status).toBe(400);

    // Admin resets member1 password with mustChangePassword = true
    const tempPassword = 'TempResetPassword987654!';
    const resetRes = await harness.req(
      '/api/admin/users/u-member/reset-password',
      'POST',
      { password: tempPassword, mustChangePassword: true },
      adminCookie,
    );
    expect(resetRes.status).toBe(200);

    // Existing member session is revoked immediately
    const oldSessionCheck = await harness.req('/api/auth/me', 'GET', undefined, memberCookie);
    expect(oldSessionCheck.status).toBe(401);

    // Member logs in with temporary password
    const tempLogin = await harness.req('/api/auth/login', 'POST', {
      username: 'member1',
      password: tempPassword,
    });
    expect(tempLogin.status).toBe(200);
    const tempCookie = tempLogin.cookie!;

    // /auth/me reports mustChangePassword = 1
    const meBefore = await harness.req('/api/auth/me', 'GET', undefined, tempCookie);
    expect(meBefore.status).toBe(200);
    expect(meBefore.data).toMatchObject({ username: 'member1', mustChangePassword: 1 });

    // Protected desktop API is blocked until password is changed
    const blockedDesktop = await harness.req('/api/desktop/subject_list', 'POST', {}, tempCookie);
    expect(blockedDesktop.status).toBe(403);

    // Reusing the same temporary password is rejected even without resending currentPassword
    const samePw = await harness.req(
      '/api/auth/change-password',
      'POST',
      { newPassword: tempPassword },
      tempCookie,
    );
    expect(samePw.status).toBe(400);

    // Changing to a new personal password (without re-entering temp password) rotates session and unlocks app
    const personalPassword = 'MyOwnPersonalSecretPassword2026!';
    const changed = await harness.req(
      '/api/auth/change-password',
      'POST',
      { newPassword: personalPassword },
      tempCookie,
    );
    expect(changed.status).toBe(200);
    const rotatedCookie = changed.cookie!;
    expect(rotatedCookie).toBeTruthy();

    // Old temp session cookie is no longer valid
    expect((await harness.req('/api/auth/me', 'GET', undefined, tempCookie)).status).toBe(401);

    // Rotated session has mustChangePassword = 0 and can access desktop APIs
    const meAfter = await harness.req('/api/auth/me', 'GET', undefined, rotatedCookie);
    expect(meAfter.status).toBe(200);
    expect(meAfter.data).toMatchObject({ username: 'member1', mustChangePassword: 0 });
    expect((await harness.req('/api/desktop/subject_list', 'POST', {}, rotatedCookie)).status).toBe(200);

    // Once mustChangePassword is 0, voluntary password change still strictly requires currentPassword
    const missingCurrent = await harness.req(
      '/api/auth/change-password',
      'POST',
      { newPassword: 'AnotherStrongPassword2026!' },
      rotatedCookie,
    );
    expect(missingCurrent.status).toBe(400);
  });

  it('serves /robots.txt and /favicon.ico without auth or D1 queries and attaches X-Robots-Tag', async () => {
    const throwingDb = {
      prepare() {
        throw new Error('DB should not be queried for /robots.txt or /favicon.ico');
      },
    } as unknown as D1Database;
    const env = {
      DB: throwingDb,
      APP_ORIGIN: ORIGIN,
      ASSETS: { fetch: async () => new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }) } as unknown as Fetcher,
    };

    const robots = await worker.fetch(new Request(`${ORIGIN}/robots.txt`), env);
    expect(robots.status).toBe(200);
    expect(await robots.text()).toBe('User-agent: *\nDisallow: /\n');
    expect(robots.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');

    const favicon = await worker.fetch(new Request(`${ORIGIN}/favicon.ico`), env);
    expect(favicon.status).toBe(204);
    expect(favicon.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');

    const loginPage = await worker.fetch(new Request(`${ORIGIN}/login`), env);
    expect(loginPage.status).toBe(200);
    expect(loginPage.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');

    const trailingSlashEnv = { ...env, APP_ORIGIN: `${ORIGIN}/` };
    const loginWithSlash = await worker.fetch(new Request(`${ORIGIN}/login`), trailingSlashEnv);
    expect(loginWithSlash.status).toBe(200);
  });
});
