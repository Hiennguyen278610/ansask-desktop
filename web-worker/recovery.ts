import { Hono } from 'hono';
import { z } from 'zod';
import { clientIp, reserveAttempt } from './attempts';
import { hashPassword, resolvePbkdf2Iterations, toHex } from './password';

export type RecoveryBindings = {
  DB: D1Database;
  PBKDF2_ITERATIONS?: string;
  RESET_SECRET?: string;
  EMAIL_FROM?: string;
  EMAIL_DELIVERY?: 'preview' | 'email';
  EMAIL?: { send(message: { to: string; from: string; subject: string; text: string }): Promise<unknown> };
};

export const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_.-]{3,48}$/);
export const email = z.string().trim().toLowerCase().max(254).email();
export const newPassword = z.string().min(15).max(128);
export const now = () => Math.floor(Date.now() / 1000);
const requestSchema = z.object({ username }).strict();
const resetSchema = requestSchema.extend({ code: z.string().regex(/^\d{6}$/), password: newPassword });
const recovery = new Hono<{ Bindings: RecoveryBindings }>();
const encoder = new TextEncoder();

function generateCode() {
  const random = new Uint32Array(1);
  do { crypto.getRandomValues(random); } while (random[0] >= 4_294_000_000);
  return String(random[0] % 1_000_000).padStart(6, '0');
}

async function codeDigest(secret: string, challenge: string, code: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(`${challenge}:${code}`))));
}

async function sendCode(env: RecoveryBindings, name: string, secret: string, from: string, mail: NonNullable<RecoveryBindings['EMAIL']>) {
  const user = await env.DB.prepare('SELECT id, email, session_version FROM users WHERE username = ? AND active = 1 AND email IS NOT NULL')
    .bind(name).first<{ id: string; email: string; session_version: number }>();
  if (!user) return;
  const code = generateCode();
  const challenge = crypto.randomUUID();
  const timestamp = now();
  const result = await env.DB.prepare(`INSERT INTO password_resets (user_id, challenge, digest, expires_at, session_version)
    SELECT id, ?, ?, ?, session_version FROM users WHERE id = ? AND email = ? AND active = 1 AND session_version = ?
    ON CONFLICT(user_id) DO UPDATE SET challenge = excluded.challenge, digest = excluded.digest,
    expires_at = excluded.expires_at, attempts = 0, session_version = excluded.session_version
    WHERE password_resets.expires_at <= ? OR password_resets.session_version <> excluded.session_version`)
    .bind(challenge, await codeDigest(secret, challenge, code), timestamp + 600, user.id, user.email, user.session_version, timestamp).run();
  if (!result.meta.changes) return;
  try {
    await mail.send({ to: user.email, from, subject: 'Mã khôi phục mật khẩu AnsAsk',
      text: `Mã xác thực AnsAsk của bạn là ${code}. Mã dùng một lần và hết hạn sau 10 phút.` });
  } catch (error) {
    await env.DB.prepare('DELETE FROM password_resets WHERE user_id = ? AND challenge = ?').bind(user.id, challenge).run();
    throw error;
  }
}

recovery.post('/auth/forgot-password', async (c) => {
  const { RESET_SECRET, EMAIL_FROM, EMAIL, EMAIL_DELIVERY } = c.env;
  if (!RESET_SECRET || RESET_SECRET.length < 32 || !EMAIL_FROM || !EMAIL) {
    return c.json({ message: 'Gửi mã khôi phục chưa được cấu hình.' }, 503);
  }
  const retry = await reserveAttempt(c.env.DB, `recovery-send:${clientIp(c.req.raw)}`, now(), [[3600, 5]]);
  if (retry) return c.json({ message: 'Bạn gửi yêu cầu quá nhiều lần.' }, 429, { 'Retry-After': String(retry) });
  const parsed = requestSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ message: 'Tên đăng nhập không hợp lệ.' }, 400);
  c.executionCtx.waitUntil(sendCode(c.env, parsed.data.username, RESET_SECRET, EMAIL_FROM, EMAIL)
    .catch(() => console.error('AnsAsk password recovery email failed')));
  return c.json({ ok: true, delivery: EMAIL_DELIVERY === 'preview' ? 'preview' : 'email' }, 202);
});

recovery.post('/auth/reset-password', async (c) => {
  const { DB, RESET_SECRET } = c.env;
  if (!RESET_SECRET || RESET_SECRET.length < 32) return c.json({ message: 'Khôi phục mật khẩu chưa được cấu hình.' }, 503);
  const retry = await reserveAttempt(DB, `recovery-verify:${clientIp(c.req.raw)}`, now(), [[600, 20]]);
  if (retry) return c.json({ message: 'Bạn thử mã quá nhiều lần.' }, 429, { 'Retry-After': String(retry) });
  const parsed = resetSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ message: 'Nhập mã 6 chữ số và mật khẩu mới dài ít nhất 15 ký tự.' }, 400);
  const { username, code, password } = parsed.data;
  const reset = await DB.prepare(`UPDATE password_resets SET attempts = attempts + 1
    WHERE user_id = (SELECT id FROM users WHERE username = ? AND active = 1 AND session_version = password_resets.session_version)
    AND expires_at > ? AND attempts < 5 RETURNING user_id, challenge, digest`)
    .bind(username, now()).first<{ user_id: string; challenge: string; digest: string }>();
  const invalid = () => c.json({ message: 'Mã không đúng, hết hạn hoặc đã dùng hết lượt thử.' }, 400);
  const digest = await codeDigest(RESET_SECRET, reset?.challenge ?? 'missing', code);
  if (!reset || !crypto.subtle.timingSafeEqual(encoder.encode(digest), encoder.encode(reset.digest))) return invalid();

  const hash = await hashPassword(password, resolvePbkdf2Iterations(c.env.PBKDF2_ITERATIONS));
  const [changed] = await DB.batch([
    DB.prepare(`UPDATE users SET password_hash = ?, must_change_password = 0, session_version = session_version + 1
      WHERE id = ? AND active = 1 AND EXISTS (SELECT 1 FROM password_resets p
        WHERE p.user_id = users.id AND p.challenge = ? AND p.expires_at > ? AND p.session_version = users.session_version)`)
      .bind(hash, reset.user_id, reset.challenge, now()),
    DB.prepare('DELETE FROM auth_sessions WHERE user_id = ? AND EXISTS (SELECT 1 FROM users WHERE id = ? AND password_hash = ?)')
      .bind(reset.user_id, reset.user_id, hash),
    DB.prepare('DELETE FROM password_resets WHERE user_id = ? AND challenge = ? AND EXISTS (SELECT 1 FROM users WHERE id = ? AND password_hash = ?)')
      .bind(reset.user_id, reset.challenge, reset.user_id, hash),
  ]);
  if (!changed.meta.changes) return invalid();
  return c.json({ ok: true });
});

export default recovery;
