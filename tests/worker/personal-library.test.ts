import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { Hono } from 'hono';
import { beforeEach, describe, expect, it } from 'vitest';
import desktopApi from '../../web-worker/desktop-api';
import { normalizeShareConfig } from '../../web-worker/shares';

type TestUser = { id: string; role: 'admin' | 'user'; permissions: number };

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

function createTestD1() {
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
  };

  return { sqlite, d1: d1 as unknown as D1Database };
}

function createHarness() {
  const { sqlite, d1 } = createTestD1();
  let actingUser: TestUser = { id: 'u-alice', role: 'user', permissions: 0 };

  const app = new Hono<{ Bindings: { DB: D1Database }; Variables: { user: TestUser } }>();
  app.use('*', async (c, next) => {
    c.set('user', actingUser);
    await next();
  });
  app.route('/', desktopApi);

  const seedUser = (id: string, username: string, role: 'admin' | 'user' = 'user', active = 1) => {
    sqlite
      .prepare('INSERT INTO users (id, username, password_hash, role, active) VALUES (?, ?, ?, ?, ?)')
      .run(id, username, 'hash', role, active);
  };

  const call = async (user: TestUser, command: string, body: unknown = {}) => {
    actingUser = user;
    const res = await app.request(
      `/desktop/${command}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      { DB: d1 },
    );
    const json = await res.json().catch(() => null);
    return { status: res.status, data: json };
  };

  return { sqlite, call, seedUser };
}

const sampleExamInput = {
  title: 'Đề Giải tích 1',
  questions: [
    {
      content: '2 + 2 = ?',
      options: [
        { content: '3', isCorrect: false },
        { content: '4', isCorrect: true },
      ],
    },
    {
      content: '3 * 3 = ?',
      options: [
        { content: '9', isCorrect: true },
        { content: '6', isCorrect: false },
      ],
    },
  ],
};

describe('normalizeShareConfig', () => {
  it('deduplicates recipients, clears them when shareAll is true, and clears allowAnswers when not sharing', () => {
    expect(
      normalizeShareConfig({
        shareAll: false,
        allowAnswers: true,
        recipientIds: ['b', 'c', 'b'],
        ownerId: 'a',
      }),
    ).toEqual({
      ok: true,
      shareAll: false,
      allowAnswers: true,
      recipientIds: ['b', 'c'],
    });

    expect(
      normalizeShareConfig({
        shareAll: true,
        allowAnswers: true,
        recipientIds: ['b'],
        ownerId: 'a',
      }),
    ).toEqual({
      ok: true,
      shareAll: true,
      allowAnswers: true,
      recipientIds: [],
    });

    expect(
      normalizeShareConfig({
        shareAll: false,
        allowAnswers: true,
        recipientIds: [],
        ownerId: 'a',
      }),
    ).toEqual({
      ok: true,
      shareAll: false,
      allowAnswers: false,
      recipientIds: [],
    });
  });

  it('rejects sharing with self or exceeding 100 recipients', () => {
    expect(
      normalizeShareConfig({
        shareAll: false,
        allowAnswers: false,
        recipientIds: ['a'],
        ownerId: 'a',
      }).ok,
    ).toBe(false);

    const many = Array.from({ length: 101 }, (_, i) => `u-${i}`);
    expect(
      normalizeShareConfig({
        shareAll: false,
        allowAnswers: false,
        recipientIds: many,
        ownerId: 'a',
      }).ok,
    ).toBe(false);
  });
});

describe('Personal library ownership & take-only sharing', () => {
  const admin: TestUser = { id: 'u-admin', role: 'admin', permissions: 0 };
  const alice: TestUser = { id: 'u-alice', role: 'user', permissions: 0 };
  const bob: TestUser = { id: 'u-bob', role: 'user', permissions: 0 };
  const carol: TestUser = { id: 'u-carol', role: 'user', permissions: 0 };

  let harness: ReturnType<typeof createHarness>;

  beforeEach(() => {
    harness = createHarness();
    harness.seedUser(admin.id, 'admin', 'admin', 1);
    harness.seedUser(alice.id, 'alice', 'user', 1);
    harness.seedUser(bob.id, 'bob', 'user', 1);
    harness.seedUser(carol.id, 'carol', 'user', 1);
    harness.seedUser('u-disabled', 'disabled_user', 'user', 0);
  });

  it('isolates personal libraries so neither other users nor admin can access private items', async () => {
    const subRes = await harness.call(alice, 'subject_create', { name: 'Toán cao cấp', icon: 'acorn_seed.svg' });
    expect(subRes.status).toBe(200);
    const subjectId = (subRes.data as { id: string }).id;

    const examRes = await harness.call(alice, 'exam_create', { subjectId, input: sampleExamInput });
    expect(examRes.status).toBe(200);
    const examId = (examRes.data as { id: string }).id;

    // Admin and Bob do not see Alice's subject in their lists or stats
    const adminSubjects = await harness.call(admin, 'subject_list', {});
    expect((adminSubjects.data as { items: unknown[] }).items).toHaveLength(0);
    const bobStats = await harness.call(bob, 'stats_totals', {});
    expect(bobStats.data).toMatchObject({ subjects: 0, exams: 0, questions: 0, attempts: 0 });
    const aliceStats = await harness.call(alice, 'stats_totals', {});
    expect(aliceStats.data).toMatchObject({ subjects: 1, exams: 1, questions: 2, attempts: 0 });

    // Direct IDOR probes by Admin and Bob are rejected with 403
    for (const outsider of [admin, bob]) {
      expect((await harness.call(outsider, 'subject_get', { id: subjectId })).status).toBe(403);
      expect((await harness.call(outsider, 'exam_list', { subjectId })).status).toBe(403);
      expect((await harness.call(outsider, 'exam_get', { id: examId })).status).toBe(403);
      expect((await harness.call(outsider, 'question_list_all', { examId })).status).toBe(403);
      expect((await harness.call(outsider, 'question_list_review', { examId })).status).toBe(403);
      expect((await harness.call(outsider, 'subject_rename', { id: subjectId, name: 'Hacked' })).status).toBe(403);
      expect((await harness.call(outsider, 'subject_soft_delete', { id: subjectId })).status).toBe(403);
      expect((await harness.call(outsider, 'exam_create', { subjectId, input: sampleExamInput })).status).toBe(403);
      expect((await harness.call(outsider, 'exam_rename', { id: examId, title: 'Hacked' })).status).toBe(403);
      expect((await harness.call(outsider, 'exam_update', { id: examId, input: sampleExamInput })).status).toBe(403);
      expect((await harness.call(outsider, 'exam_soft_delete', { id: examId })).status).toBe(403);
      expect((await harness.call(outsider, 'share_get', { kind: 'exam', id: examId })).status).toBe(403);
      expect(
        (
          await harness.call(outsider, 'share_set', {
            kind: 'exam',
            id: examId,
            shareAll: true,
            allowAnswers: true,
            recipientIds: [],
          })
        ).status,
      ).toBe(403);
    }

    // Alice can review her own exam answers
    const reviewRes = await harness.call(alice, 'question_list_review', { examId });
    expect(reviewRes.status).toBe(200);
    expect((reviewRes.data as { options: { isCorrect: boolean }[] }[])[0].options.some((o) => o.isCorrect)).toBe(true);
  });

  it('supports direct exam sharing, take-only restrictions, answer-visibility toggle, and revocation', async () => {
    const subRes = await harness.call(alice, 'subject_create', { name: 'Vật lý', icon: 'acorn_seed.svg' });
    const subjectId = (subRes.data as { id: string }).id;
    const examRes = await harness.call(alice, 'exam_create', { subjectId, input: sampleExamInput });
    const examId = (examRes.data as { id: string }).id;

    // Recipients list returns only active users excluding Alice
    const recipientsRes = await harness.call(alice, 'share_recipients', {});
    expect(recipientsRes.status).toBe(200);
    expect((recipientsRes.data as { username: string }[]).map((r) => r.username)).toEqual(['admin', 'bob', 'carol']);

    // Cannot share with inactive user
    const invalidShare = await harness.call(alice, 'share_set', {
      kind: 'exam',
      id: examId,
      shareAll: false,
      allowAnswers: false,
      recipientIds: ['u-disabled'],
    });
    expect(invalidShare.status).toBe(400);

    // Share directly with Bob, allowAnswers = false
    const shareRes = await harness.call(alice, 'share_set', {
      kind: 'exam',
      id: examId,
      shareAll: false,
      allowAnswers: false,
      recipientIds: [bob.id],
    });
    expect(shareRes.status).toBe(200);
    expect(shareRes.data).toEqual({ shareAll: false, allowAnswers: false, recipientIds: [bob.id] });

    // Bob sees standalone shared exam; Carol does not
    const bobShared = await harness.call(bob, 'shared_list', {});
    expect((bobShared.data as { subjects: unknown[]; exams: { id: string; ownerUsername: string; allowAnswersAfterSubmit: boolean }[] }).exams).toMatchObject([
      { id: examId, ownerUsername: 'alice', allowAnswersAfterSubmit: false },
    ]);
    const carolShared = await harness.call(carol, 'shared_list', {});
    expect((carolShared.data as { subjects: unknown[]; exams: unknown[] })).toEqual({ subjects: [], exams: [] });

    // Bob can view safe subject breadcrumb metadata, but NOT Alice's full subject exam list
    const bobSubject = await harness.call(bob, 'subject_get', { id: subjectId });
    expect(bobSubject.status).toBe(200);
    expect(bobSubject.data).toMatchObject({ id: subjectId, name: 'Vật lý', isOwner: false, ownerUsername: 'alice', examCount: 0 });
    expect((await harness.call(bob, 'exam_list', { subjectId })).status).toBe(403);

    // Bob can load stripped questions, NEVER review answers or mutate
    const bobQuestionsRes = await harness.call(bob, 'question_list_all', { examId });
    expect(bobQuestionsRes.status).toBe(200);
    const bobQuestions = bobQuestionsRes.data as { id: string; options: { id: string; isCorrect: boolean }[] }[];
    expect(bobQuestions.every((q) => q.options.every((o) => o.isCorrect === false))).toBe(true);
    expect((await harness.call(bob, 'question_list_review', { examId })).status).toBe(403);
    expect((await harness.call(bob, 'exam_rename', { id: examId, title: 'No' })).status).toBe(403);

    // Bob saves a draft and submits an attempt (1 right, 1 wrong)
    const startedAt = Date.now();
    expect(
      (
        await harness.call(bob, 'session_save', {
          examId,
          mode: 'quiz',
          startedAt,
          elapsedSec: 12,
          currentIndex: 0,
          questions: bobQuestions.map((q) => ({ id: q.id, options: q.options.map((o) => ({ id: o.id })) })),
          answers: { [bobQuestions[0].id]: bobQuestions[0].options[1].id },
        })
      ).status,
    ).toBe(200);
    expect((await harness.call(bob, 'session_get', { examId })).data).not.toBeNull();

    const submitRes = await harness.call(bob, 'attempt_save', {
      examId,
      mode: 'quiz',
      startedAt,
      elapsedSec: 25,
      questions: bobQuestions.map((q) => ({ id: q.id, options: q.options.map((o) => ({ id: o.id })) })),
      answers: {
        [bobQuestions[0].id]: { selectedOptionId: bobQuestions[0].options[1].id }, // correct ('4')
        [bobQuestions[1].id]: { selectedOptionId: bobQuestions[1].options[1].id }, // wrong ('6')
      },
    });
    expect(submitRes.status).toBe(200);
    const attemptId = (submitRes.data as { id: string }).id;

    // With allowAnswers=false: attempt_get strips isCorrect and marks answersHidden=true
    const hiddenAttemptRes = await harness.call(bob, 'attempt_get', { id: attemptId });
    expect(hiddenAttemptRes.status).toBe(200);
    const hiddenAttempt = hiddenAttemptRes.data as {
      correct: number;
      total: number;
      answersHidden: boolean;
      questions: { options: { isCorrect: boolean }[] }[];
    };
    expect(hiddenAttempt.correct).toBe(1);
    expect(hiddenAttempt.total).toBe(2);
    expect(hiddenAttempt.answersHidden).toBe(true);
    expect(hiddenAttempt.questions.every((q) => q.options.every((o) => o.isCorrect === false))).toBe(true);

    // Alice turns ON allowAnswers -> takes effect immediately on next attempt_get
    await harness.call(alice, 'share_set', {
      kind: 'exam',
      id: examId,
      shareAll: false,
      allowAnswers: true,
      recipientIds: [bob.id],
    });
    const visibleAttemptRes = await harness.call(bob, 'attempt_get', { id: attemptId });
    const visibleAttempt = visibleAttemptRes.data as {
      answersHidden: boolean;
      questions: { options: { isCorrect: boolean }[] }[];
    };
    expect(visibleAttempt.answersHidden).toBe(false);
    expect(visibleAttempt.questions[1].options[0].isCorrect).toBe(true);

    // Alice revokes share -> Bob immediately loses practice access & answer visibility, but keeps his attempt history
    await harness.call(alice, 'share_set', {
      kind: 'exam',
      id: examId,
      shareAll: false,
      allowAnswers: false,
      recipientIds: [],
    });
    expect((await harness.call(bob, 'question_list_all', { examId })).status).toBe(403);
    expect(
      (
        await harness.call(bob, 'flashcard_check', {
          examId,
          startedAt: startedAt + 1000,
          questionId: bobQuestions[0].id,
          optionId: bobQuestions[0].options[1].id,
        })
      ).status,
    ).toBe(403);
    const revokedExam = await harness.call(bob, 'exam_get', { id: examId });
    expect(revokedExam.status).toBe(200);
    expect(revokedExam.data).toMatchObject({ id: examId, isOwner: false, canPractice: false, allowAnswersAfterSubmit: false });
    const revokedAttempt = await harness.call(bob, 'attempt_get', { id: attemptId });
    expect(revokedAttempt.status).toBe(200);
    expect((revokedAttempt.data as { answersHidden: boolean }).answersHidden).toBe(true);
  });

  it('supports broadcast subject sharing, deduplicates shared exams inside shared subject, and cleans shares on purge', async () => {
    const subRes = await harness.call(alice, 'subject_create', { name: 'Hóa học', icon: 'acorn_seed.svg' });
    const subjectId = (subRes.data as { id: string }).id;
    const examRes = await harness.call(alice, 'exam_create', { subjectId, input: sampleExamInput });
    const examId = (examRes.data as { id: string }).id;

    // Share both subject (broadcast to all) and exam directly
    await harness.call(alice, 'share_set', {
      kind: 'subject',
      id: subjectId,
      shareAll: true,
      allowAnswers: true,
      recipientIds: [],
    });
    await harness.call(alice, 'share_set', {
      kind: 'exam',
      id: examId,
      shareAll: true,
      allowAnswers: false,
      recipientIds: [],
    });

    // Carol sees the subject in shared_list, and exam is NOT duplicated in standalone exams list
    const carolShared = await harness.call(carol, 'shared_list', {});
    const payload = carolShared.data as {
      subjects: { id: string; allowAnswersAfterSubmit: boolean }[];
      exams: { id: string }[];
    };
    expect(payload.subjects).toHaveLength(1);
    expect(payload.subjects[0]).toMatchObject({ id: subjectId, allowAnswersAfterSubmit: true });
    expect(payload.exams).toHaveLength(0);

    // Carol can list exams inside the shared subject and take them
    const carolExams = await harness.call(carol, 'exam_list', { subjectId });
    expect(carolExams.status).toBe(200);
    expect((carolExams.data as { items: { id: string; isOwner: boolean; allowAnswersAfterSubmit: boolean }[] }).items).toMatchObject([
      { id: examId, isOwner: false, allowAnswersAfterSubmit: true },
    ]);

    // Soft-delete subject removes access for recipients & isolates trash to owner
    await harness.call(alice, 'subject_soft_delete', { id: subjectId });
    expect((await harness.call(carol, 'exam_list', { subjectId })).status).toBe(404);
    expect((await harness.call(bob, 'trash_list', { kind: 'subject' })).data).toMatchObject({ items: [] });
    expect((await harness.call(admin, 'trash_list', { kind: 'subject' })).data).toMatchObject({ items: [] });
    expect((await harness.call(bob, 'trash_restore', { kind: 'subject', id: subjectId })).status).toBe(404);
    expect((await harness.call(alice, 'trash_list', { kind: 'subject' })).data).toMatchObject({
      items: [{ id: subjectId }],
    });

    // Purge subject removes both subject and child exam rows from web_shares via triggers
    const purgeRes = await harness.call(alice, 'trash_purge', { kind: 'subject', id: subjectId });
    expect(purgeRes.status).toBe(200);
    const remainingShares = harness.sqlite
      .prepare('SELECT count(*) AS total FROM web_shares')
      .get() as { total: number };
    expect(remainingShares.total).toBe(0);
  });

  it('backfills pre-existing subjects and quizzes to the first active admin on migration 0008', () => {
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec('PRAGMA foreign_keys = ON;');
    const migrationsDir = join(process.cwd(), 'web-worker', 'migrations');
    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of files.filter((f) => !f.startsWith('0008_'))) {
      sqlite.exec(readFileSync(join(migrationsDir, file), 'utf8'));
    }

    sqlite
      .prepare('INSERT INTO users (id, username, password_hash, role, active) VALUES (?, ?, ?, ?, ?)')
      .run('admin-1', 'admin1', 'hash', 'admin', 1);
    sqlite
      .prepare('INSERT INTO users (id, username, password_hash, role, active) VALUES (?, ?, ?, ?, ?)')
      .run('user-1', 'user1', 'hash', 'user', 1);
    sqlite
      .prepare('INSERT INTO web_subjects (id, name, name_search, icon, created_at) VALUES (?, ?, ?, ?, ?)')
      .run('legacy-sub', 'Legacy Subject', 'legacy subject', 'acorn_seed.svg', 1000);
    sqlite
      .prepare('INSERT INTO web_quizzes (id, subject, subject_id, title, title_search, questions, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run('legacy-quiz', 'Legacy Subject', 'legacy-sub', 'Legacy Quiz', 'legacy quiz', '[]', 1, 1000);

    const mig8 = files.find((f) => f.startsWith('0008_'))!;
    sqlite.exec(readFileSync(join(migrationsDir, mig8), 'utf8'));

    const sub = sqlite.prepare('SELECT owner_id AS ownerId FROM web_subjects WHERE id = ?').get('legacy-sub') as { ownerId: string };
    const quiz = sqlite.prepare('SELECT owner_id AS ownerId FROM web_quizzes WHERE id = ?').get('legacy-quiz') as { ownerId: string };
    expect(sub.ownerId).toBe('admin-1');
    expect(quiz.ownerId).toBe('admin-1');
  });
});

describe('500-question uploads and paged reads', () => {
  const alice: TestUser = { id: 'alice', role: 'user', permissions: 0 };
  const bob: TestUser = { id: 'bob', role: 'user', permissions: 0 };
  let h: ReturnType<typeof createHarness>;
  let subjectId: string;
  const questions = (count: number) => Array.from({ length: count }, (_, i) => ({
    content: `Câu ${i + 1}: Tiếng Việt`,
    options: [{ content: 'Đúng', isCorrect: true }, { content: 'Sai', isCorrect: false }],
  }));
  const begin = async (total: number, id?: string) => {
    const uploadId = crypto.randomUUID();
    const result = await h.call(alice, 'exam_upload_begin', { uploadId, title: 'Đề 500 câu', total,
      ...(id ? { id } : { subjectId }) });
    return { uploadId, ...result };
  };
  beforeEach(async () => {
    h = createHarness();
    h.seedUser(alice.id, 'alice');
    h.seedUser(bob.id, 'bob');
    subjectId = (await h.call(alice, 'subject_create', { name: 'Toán' })).data.id;
  });

  it('stages five sequential batches, commits atomically and returns the same receipt on retry', async () => {
    const upload = await begin(500);
    expect(upload.status).toBe(200);
    const qs = questions(500);
    for (let offset = 0; offset < 500; offset += 100) {
      const chunk = { uploadId: upload.uploadId, offset, questions: qs.slice(offset, offset + 100) };
      expect((await h.call(alice, 'exam_upload_chunk', chunk)).data.received).toBe(offset + 100);
      // Lost-response retries never append duplicate questions.
      expect((await h.call(alice, 'exam_upload_chunk', chunk)).data.received).toBe(offset + 100);
      expect(h.sqlite.prepare('SELECT count(*) AS n FROM web_quizzes').get()).toMatchObject({ n: 0 });
    }
    const commit = await h.call(alice, 'exam_upload_commit', { uploadId: upload.uploadId });
    expect(commit.status).toBe(200);
    expect(commit.data).toMatchObject({ title: 'Đề 500 câu', questionCount: 500, isOwner: true, sharedAll: false });
    expect((await h.call(alice, 'exam_upload_commit', { uploadId: upload.uploadId })).data).toEqual(commit.data);
    expect(h.sqlite.prepare('SELECT count(*) AS n FROM web_exam_upload_chunks').get()).toMatchObject({ n: 0 });
    const stored = h.sqlite.prepare('SELECT questions FROM web_quizzes WHERE id = ?').get(commit.data.id) as { questions: string };
    expect(JSON.parse(stored.questions)).toEqual(qs);

    let revision: number | undefined;
    const all: { id: string; options: { id: string; isCorrect: boolean }[] }[] = [];
    for (let offset = 0; offset < 500; offset += 100) {
      const page = await h.call(alice, 'question_list_page', { examId: commit.data.id, offset, revision });
      expect(page.status).toBe(200);
      expect(page.data.items).toHaveLength(100);
      expect(page.data.nextOffset).toBe(offset === 400 ? null : offset + 100);
      expect(page.data.items[0].id).toBe(String(offset));
      expect(page.data.items[0].options[0].isCorrect).toBe(false);
      revision = page.data.revision;
      all.push(...page.data.items);
    }
    const review = await h.call(alice, 'question_list_page', { examId: commit.data.id, offset: 400, review: true });
    expect(review.data.items[0].options[0].isCorrect).toBe(true);
    expect((await h.call(alice, 'flashcard_check', { examId: commit.data.id, startedAt: 222,
      questionId: '499', optionId: '499-0' })).data).toEqual({ correct: true });
    const answers = Object.fromEntries(all.map((q) => [q.id, q.options[0].id]));
    const session = { examId: commit.data.id, questions: all, mode: 'quiz', startedAt: 12345,
      elapsedSec: 60, currentIndex: 499, answers };
    expect((await h.call(alice, 'session_save', session)).status).toBe(200);
    expect((await h.call(alice, 'session_get', { examId: commit.data.id })).data.questions).toHaveLength(500);
    const attempt = await h.call(alice, 'attempt_save', { ...session,
      answers: Object.fromEntries(all.map((q) => [q.id, { selectedOptionId: q.options[0].id }])) });
    expect(attempt.status).toBe(200);
    expect((await h.call(alice, 'attempt_get', { id: attempt.data.id })).data).toMatchObject({ correct: 500, total: 500, score: 10 });
  });

  it('preserves an existing exam until a complete update, increments revision and clears stale drafts', async () => {
    const exam = await h.call(alice, 'exam_create', { subjectId, input: sampleExamInput });
    const id = exam.data.id;
    const initial = await h.call(alice, 'question_list_page', { examId: id });
    const upload = await begin(152, id);
    const qs = questions(152);
    expect((await h.call(alice, 'exam_upload_chunk', { uploadId: upload.uploadId, offset: 0, questions: qs.slice(0, 100) })).status).toBe(200);
    expect((await h.call(alice, 'exam_upload_commit', { uploadId: upload.uploadId })).status).toBe(409);
    expect((await h.call(alice, 'exam_get', { id })).data.questionCount).toBe(2);
    h.sqlite.prepare('INSERT INTO web_quiz_drafts (user_id, quiz_id, started_at, payload) VALUES (?, ?, 1, ?)').run(alice.id, id, '{}');
    await h.call(alice, 'exam_upload_chunk', { uploadId: upload.uploadId, offset: 100, questions: qs.slice(100) });
    const commit = await h.call(alice, 'exam_upload_commit', { uploadId: upload.uploadId });
    expect(commit.status).toBe(200);
    expect(commit.data.questionCount).toBe(152);
    expect((await h.call(alice, 'session_get', { examId: id })).data).toBeNull();
    expect((await h.call(alice, 'question_list_page', { examId: id, offset: 100, revision: initial.data.revision })).status).toBe(409);
    expect((await h.call(alice, 'question_list_page', { examId: id, offset: 100 })).data.items[0].id).toBe('1:100');
  });

  it('rejects over-limit, out-of-order, invalid and mismatched retry batches without changing progress', async () => {
    expect((await begin(501)).status).toBe(400);
    const upload = await begin(152);
    const key = { uploadId: upload.uploadId };
    expect((await h.call(alice, 'exam_upload_chunk', { ...key, offset: 0, questions: questions(101) })).status).toBe(400);
    expect((await h.call(alice, 'exam_upload_chunk', { ...key, offset: 100, questions: questions(52) })).status).toBe(409);
    const invalid = questions(1);
    invalid[0].options[0].isCorrect = false;
    expect((await h.call(alice, 'exam_upload_chunk', { ...key, offset: 0, questions: invalid })).status).toBe(400);
    expect((await h.call(alice, 'exam_upload_chunk', { ...key, offset: 0, questions: questions(100) })).status).toBe(200);
    const changed = questions(100);
    changed[0].content = 'Thay đổi';
    expect((await h.call(alice, 'exam_upload_chunk', { ...key, offset: 0, questions: changed })).status).toBe(409);
    expect(h.sqlite.prepare('SELECT received FROM web_exam_uploads WHERE id = ?').get(upload.uploadId)).toMatchObject({ received: 100 });
    // Beginning the same operation again returns the durable progress.
    expect((await h.call(alice, 'exam_upload_begin', { ...key, subjectId, title: 'Đề 500 câu', total: 152 })).data.received).toBe(100);
  });

  it('enforces ownership, expiry, cancellation and concurrent edit protection', async () => {
    const exam = await h.call(alice, 'exam_create', { subjectId, input: sampleExamInput });
    const upload = await begin(1, exam.data.id);
    const key = { uploadId: upload.uploadId };
    expect((await h.call(bob, 'exam_upload_begin', { uploadId: crypto.randomUUID(), subjectId, title: 'hack', total: 1 })).status).toBe(403);
    expect((await h.call(bob, 'exam_upload_chunk', { ...key, offset: 0, questions: questions(1) })).status).toBe(404);
    expect((await h.call(bob, 'exam_upload_commit', key)).status).toBe(404);
    expect((await h.call(bob, 'exam_upload_cancel', key)).status).toBe(404);
    expect((await h.call(bob, 'question_list_page', { examId: exam.data.id })).status).toBe(403);
    await h.call(alice, 'exam_upload_chunk', { ...key, offset: 0, questions: questions(1) });
    await h.call(alice, 'exam_update', { id: exam.data.id, input: { ...sampleExamInput, title: 'Đã sửa ở cửa sổ khác' } });
    expect((await h.call(alice, 'exam_upload_commit', key)).status).toBe(409);
    expect((await h.call(alice, 'exam_get', { id: exam.data.id })).data.title).toBe('Đã sửa ở cửa sổ khác');
    await h.call(alice, 'exam_upload_cancel', key);
    expect(h.sqlite.prepare('SELECT count(*) AS n FROM web_exam_upload_chunks WHERE upload_id = ?').get(upload.uploadId)).toMatchObject({ n: 0 });
    const renameRace = await begin(1, exam.data.id);
    await h.call(alice, 'exam_upload_chunk', { uploadId: renameRace.uploadId, offset: 0, questions: questions(1) });
    // Rename can keep the same millisecond timestamp and question revision.
    h.sqlite.prepare('UPDATE web_quizzes SET title = ? WHERE id = ?').run('Đổi tên cùng thời điểm', exam.data.id);
    expect((await h.call(alice, 'exam_upload_commit', { uploadId: renameRace.uploadId })).status).toBe(409);
    const expired = await begin(1);
    h.sqlite.prepare('UPDATE web_exam_uploads SET expires_at = 0 WHERE id = ?').run(expired.uploadId);
    expect((await h.call(alice, 'exam_upload_commit', { uploadId: expired.uploadId })).status).toBe(404);
  });

  it('retains sharing rules for pages and refuses commit after a subject is deleted', async () => {
    const exam = await h.call(alice, 'exam_create', { subjectId, input: sampleExamInput });
    h.sqlite.prepare(`INSERT OR IGNORE INTO web_shares (target_kind, target_id, owner_id, recipient_id, recipient_key, allow_answers, created_at)
      VALUES ('exam', ?, ?, ?, ?, 0, 0)`).run(exam.data.id, alice.id, bob.id, bob.id);
    expect((await h.call(bob, 'question_list_page', { examId: exam.data.id })).status).toBe(200);
    expect((await h.call(bob, 'question_list_page', { examId: exam.data.id, review: true })).status).toBe(403);
    const upload = await begin(1);
    await h.call(alice, 'exam_upload_chunk', { uploadId: upload.uploadId, offset: 0, questions: questions(1) });
    await h.call(alice, 'subject_soft_delete', { id: subjectId });
    expect((await h.call(alice, 'exam_upload_commit', { uploadId: upload.uploadId })).status).toBe(409);
  });

  it('enforces byte limits across UTF-8 batches and reports direct-save validation errors', async () => {
    expect((await h.call(alice, 'exam_create', { subjectId, input: { title: 'Too many', questions: questions(501) } })).status).toBe(400);
    const invalid = await h.call(alice, 'exam_create', { subjectId, input: { title: 'No questions', questions: [] } });
    expect(invalid.data.message).toContain('input.questions');
    const upload = await begin(500);
    const large = questions(100).map((q) => ({ ...q, content: 'ấ'.repeat(1000) }));
    const huge = questions(100).map((q) => ({ ...q, content: 'ấ'.repeat(3000) }));
    expect((await h.call(alice, 'exam_upload_chunk', { uploadId: upload.uploadId, offset: 0, questions: huge })).status).toBe(413);
    for (let offset = 0; offset < 400; offset += 100) {
      expect((await h.call(alice, 'exam_upload_chunk', { uploadId: upload.uploadId, offset, questions: large })).status).toBe(200);
    }
    expect((await h.call(alice, 'exam_upload_chunk', { uploadId: upload.uploadId, offset: 400, questions: large })).status).toBe(413);
    expect(h.sqlite.prepare('SELECT received FROM web_exam_uploads WHERE id = ?').get(upload.uploadId)).toMatchObject({ received: 400 });
    expect((await h.call(alice, 'exam_upload_commit', { uploadId: upload.uploadId })).status).toBe(409);
  });
});
