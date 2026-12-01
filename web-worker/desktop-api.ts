import { Hono } from 'hono';
import { z } from 'zod';
import { MAX_EXAM_QUESTIONS, QUESTION_BATCH_SIZE } from '../src/domain/exam-limits';
import { examUploadCommand } from './exam-uploads';
import { toScore10 } from '../src/domain/scoring';
import type { QuizQuestion } from './quizzes';
import {
  activeExam,
  examColumns,
  examOwnerShareMetaSql,
  id,
  libraryCommand,
  mapOwnedExam,
  mapOwnedSubject,
  ms,
  page,
  subjectColumns,
  subjectOwnerShareMetaSql,
} from './library';
import { normalizeSearch } from './search';
import {
  canTakeExamSql,
  examAllowsAnswersSql,
  examSharedSql,
  shareCommand,
  subjectSharedSql,
} from './shares';

const app = new Hono<{ Bindings: { DB: D1Database }; Variables: { user: { id: string; role: 'admin' | 'user'; permissions: number } } }>();
const pageSchema = z.object({
  limit: z.number().int().min(1).max(100).default(30),
  cursor: z.object({ id, createdAt: ms.optional(), submittedAt: ms.optional() }).nullish(),
  query: z.string().max(200).optional(),
  subjectId: id.optional(),
  examId: id.optional(),
});
const session = z.object({
  examId: id,
  mode: z.enum(['quiz', 'flashcard']),
  startedAt: ms,
  elapsedSec: ms,
  questions: z.array(z.object({ id, options: z.array(z.object({ id })).max(8) })).min(1).max(MAX_EXAM_QUESTIONS),
  answers: z.record(z.unknown()),
});
const attemptColumns = `a.id, a.quiz_id AS examId, q.subject_id AS subjectId, q.title AS examTitle, s.name AS subjectName,
  a.mode, round(a.correct * 10.0 / a.total, 2) AS score, a.correct, a.total, a.submitted_at * 1000 AS submittedAt`;
const attemptsFrom = 'FROM web_quiz_attempts a JOIN web_quizzes q ON q.id = a.quiz_id JOIN web_subjects s ON s.id = q.subject_id';
const examsFrom = 'FROM web_quizzes q JOIN web_subjects s ON s.id = q.subject_id';

app.post('/desktop/:command', async (c) => {
  const command = c.req.param('command');
  const db = c.env.DB;
  const user = c.get('user').id;
  const body: unknown = await c.req.json().catch(() => null);
  const bad = () => c.json({ message: 'Dữ liệu không hợp lệ.' }, 400);
  const forbidden = (message: string) => c.json({ message }, 403);
  const missing = () => c.json({ message: 'Không tìm thấy dữ liệu.' }, 404);
  const parsed = pageSchema.safeParse(body);
  const byId = z.object({ id }).safeParse(body);
  const byExam = z.object({ examId: id }).safeParse(body);

  switch (command) {
    case 'subject_list':
    case 'exam_list':
    case 'attempt_list': {
      if (!parsed.success) return bad();
      const { limit, cursor, query, subjectId, examId } = parsed.data;
      const upper = Number.MAX_SAFE_INTEGER;
      const key = cursor?.id ?? '';
      const search = normalizeSearch(query ?? '');

      if (command === 'subject_list') {
        const rows = await db
          .prepare(`SELECT ${subjectColumns}, ${subjectOwnerShareMetaSql}
            FROM web_subjects s
            WHERE s.owner_id = ? AND s.deleted_at IS NULL
              AND (s.created_at, s.id) < (?, ?)
              AND instr(coalesce(nullif(s.name_search, ''), lower(s.name)), ?) > 0
            ORDER BY s.created_at DESC, s.id DESC LIMIT ?`)
          .bind(user, cursor?.createdAt ?? upper, key, search, limit + 1)
          .all<{
            id: string;
            name: string;
            icon: string;
            createdAt: number;
            examCount: number;
            questionCount: number;
            sharedCount: number;
            sharedAll: number;
          }>();
        return c.json(page(rows.results.map(mapOwnedSubject), limit, 'createdAt'));
      }

      if (command === 'exam_list') {
        if (!subjectId) return bad();
        const subject = await db
          .prepare(`SELECT s.id, s.owner_id AS ownerId, s.deleted_at AS deletedAt, u.username AS ownerUsername,
            ${subjectSharedSql} AS subjectShared
            FROM web_subjects s
            LEFT JOIN users u ON u.id = s.owner_id
            WHERE s.id = ?`)
          .bind(user, subjectId)
          .first<{ id: string; ownerId: string | null; deletedAt: number | null; ownerUsername: string | null; subjectShared: number }>();

        if (!subject || subject.deletedAt !== null) return missing();
        const isOwner = subject.ownerId === user;
        if (!isOwner && !subject.subjectShared) {
          return forbidden('Bạn không có quyền xem danh sách đề của môn học này.');
        }

        const cursorSec = cursor?.createdAt != null ? Math.floor(cursor.createdAt / 1000) : upper;
        if (isOwner) {
          const rows = await db
            .prepare(`SELECT ${examColumns}, ${examOwnerShareMetaSql}
              ${examsFrom}
              WHERE ${activeExam} AND q.subject_id = ? AND q.owner_id = ? AND s.owner_id = ?
                AND (q.created_at, q.id) < (?, ?)
                AND instr(coalesce(nullif(q.title_search, ''), lower(q.title)), ?) > 0
              ORDER BY q.created_at DESC, q.id DESC LIMIT ?`)
            .bind(subjectId, user, user, cursorSec, key, search, limit + 1)
            .all<{
              id: string;
              subjectId: string;
              title: string;
              questionCount: number;
              createdAt: number;
              updatedAt: number;
              sharedCount: number;
              sharedAll: number;
            }>();
          return c.json(page(rows.results.map(mapOwnedExam), limit, 'createdAt'));
        }

        const rows = await db
          .prepare(`SELECT ${examColumns},
            EXISTS (
              SELECT 1 FROM web_shares sh
              WHERE sh.owner_id = q.owner_id AND sh.recipient_key IN (?, '*') AND sh.allow_answers = 1
                AND ((sh.target_kind = 'exam' AND sh.target_id = q.id) OR (sh.target_kind = 'subject' AND sh.target_id = q.subject_id))
            ) AS allowAnswersAfterSubmit
            ${examsFrom}
            WHERE ${activeExam} AND q.subject_id = ? AND q.owner_id = s.owner_id
              AND (q.created_at, q.id) < (?, ?)
              AND instr(coalesce(nullif(q.title_search, ''), lower(q.title)), ?) > 0
            ORDER BY q.created_at DESC, q.id DESC LIMIT ?`)
          .bind(user, subjectId, cursorSec, key, search, limit + 1)
          .all<{
            id: string;
            subjectId: string;
            title: string;
            questionCount: number;
            createdAt: number;
            updatedAt: number;
            allowAnswersAfterSubmit: number;
          }>();
        const items = rows.results.map((r) => ({
          id: r.id,
          subjectId: r.subjectId,
          title: r.title,
          questionCount: Number(r.questionCount),
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
          isOwner: false,
          canPractice: true,
          ownerUsername: subject.ownerUsername ?? undefined,
          allowAnswersAfterSubmit: Boolean(r.allowAnswersAfterSubmit),
        }));
        return c.json(page(items, limit, 'createdAt'));
      }

      const cursorSec = cursor?.submittedAt != null ? Math.floor(cursor.submittedAt / 1000) : upper;
      const rows = await db
        .prepare(`SELECT ${attemptColumns} ${attemptsFrom} WHERE a.user_id = ?
          AND (a.submitted_at, a.id) < (?, ?) AND (? IS NULL OR q.subject_id = ?) AND (? IS NULL OR q.id = ?)
          ORDER BY a.submitted_at DESC, a.id DESC LIMIT ?`)
        .bind(user, cursorSec, key, subjectId ?? null, subjectId ?? null, examId ?? null, examId ?? null, limit + 1)
        .all<{ id: string; submittedAt: number }>();
      return c.json(page(rows.results, limit, 'submittedAt'));
    }

    case 'subject_get': {
      if (!byId.success) return bad();
      const row = await db
        .prepare(`SELECT ${subjectColumns}, s.owner_id AS ownerId, s.deleted_at AS deletedAt, u.username AS ownerUsername,
          ${subjectOwnerShareMetaSql},
          ${subjectSharedSql} AS subjectShared,
          EXISTS (SELECT 1 FROM web_shares sh
            WHERE sh.target_kind = 'subject' AND sh.target_id = s.id AND sh.owner_id = s.owner_id
              AND sh.recipient_key IN (?, '*') AND sh.allow_answers = 1) AS allowAnswersAfterSubmit,
          EXISTS (SELECT 1 FROM web_quizzes q JOIN web_shares sh
            ON sh.target_kind = 'exam' AND sh.target_id = q.id AND sh.owner_id = q.owner_id
            WHERE q.subject_id = s.id AND q.owner_id = s.owner_id AND q.deleted_at IS NULL AND sh.recipient_key IN (?, '*')) AS hasSharedExam,
          EXISTS (SELECT 1 FROM web_quizzes q JOIN web_quiz_attempts a ON a.quiz_id = q.id
            WHERE q.subject_id = s.id AND a.user_id = ?) AS hasAttempt
          FROM web_subjects s
          LEFT JOIN users u ON u.id = s.owner_id
          WHERE s.id = ?`)
        .bind(user, user, user, user, byId.data.id)
        .first<{
          id: string;
          name: string;
          icon: string;
          createdAt: number;
          examCount: number;
          questionCount: number;
          ownerId: string | null;
          deletedAt: number | null;
          ownerUsername: string | null;
          sharedCount: number;
          sharedAll: number;
          subjectShared: number;
          allowAnswersAfterSubmit: number;
          hasSharedExam: number;
          hasAttempt: number;
        }>();
      if (!row) return missing();
      const isOwner = row.ownerId === user;
      const isActive = row.deletedAt === null;
      const subjectShared = Boolean(row.subjectShared);
      const hasSharedExam = Boolean(row.hasSharedExam);
      const hasAttempt = Boolean(row.hasAttempt);

      if (!isActive) {
        if (!hasAttempt) return missing();
        return c.json({
          id: row.id,
          name: row.name,
          icon: row.icon,
          createdAt: row.createdAt,
          examCount: 0,
          questionCount: 0,
          isOwner,
          ...(isOwner ? {} : { ownerUsername: row.ownerUsername ?? undefined }),
        });
      }

      if (isOwner) {
        return c.json(mapOwnedSubject(row));
      }
      if (subjectShared) {
        return c.json({
          id: row.id,
          name: row.name,
          icon: row.icon,
          createdAt: row.createdAt,
          examCount: Number(row.examCount),
          questionCount: Number(row.questionCount),
          isOwner: false,
          ownerUsername: row.ownerUsername ?? undefined,
          allowAnswersAfterSubmit: Boolean(row.allowAnswersAfterSubmit),
        });
      }
      if (hasSharedExam || hasAttempt) {
        return c.json({
          id: row.id,
          name: row.name,
          icon: row.icon,
          createdAt: row.createdAt,
          examCount: 0,
          questionCount: 0,
          isOwner: false,
          ownerUsername: row.ownerUsername ?? undefined,
        });
      }
      return forbidden('Bạn không có quyền xem môn học này.');
    }

    case 'exam_get': {
      if (!byId.success) return bad();
      const row = await db
        .prepare(`SELECT ${examColumns}, q.owner_id AS ownerId, q.deleted_at AS examDeletedAt, s.deleted_at AS subjectDeletedAt,
          u.username AS ownerUsername,
          ${examSharedSql} AS isShared,
          EXISTS (SELECT 1 FROM web_quiz_attempts a WHERE a.quiz_id = q.id AND a.user_id = ?) AS hasAttempt,
          ${examOwnerShareMetaSql},
          EXISTS (
            SELECT 1 FROM web_shares sh
            WHERE sh.owner_id = q.owner_id AND sh.recipient_key IN (?, '*') AND sh.allow_answers = 1
              AND ((sh.target_kind = 'exam' AND sh.target_id = q.id) OR (sh.target_kind = 'subject' AND sh.target_id = q.subject_id))
          ) AS allowAnswersAfterSubmit
          ${examsFrom}
          LEFT JOIN users u ON u.id = q.owner_id
          WHERE q.id = ?`)
        .bind(user, user, user, byId.data.id)
        .first<{
          id: string;
          subjectId: string;
          title: string;
          questionCount: number;
          createdAt: number;
          updatedAt: number;
          ownerId: string | null;
          examDeletedAt: number | null;
          subjectDeletedAt: number | null;
          ownerUsername: string | null;
          isShared: number;
          hasAttempt: number;
          sharedCount: number;
          sharedAll: number;
          allowAnswersAfterSubmit: number;
        }>();
      if (!row) return missing();
      const isActive = row.examDeletedAt === null && row.subjectDeletedAt === null;
      const isOwner = row.ownerId === user;
      const canTake = isActive && (isOwner || Boolean(row.isShared));
      const hasAttempt = Boolean(row.hasAttempt);
      if (!canTake && !hasAttempt) {
        return isActive ? forbidden('Bạn không có quyền truy cập bộ đề này.') : missing();
      }
      return c.json({
        id: row.id,
        subjectId: row.subjectId,
        title: row.title,
        questionCount: Number(row.questionCount),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        isOwner,
        canPractice: canTake,
        ...(isOwner
          ? { sharedCount: Number(row.sharedCount), sharedAll: Boolean(row.sharedAll) }
          : {
              ownerUsername: row.ownerUsername ?? undefined,
              allowAnswersAfterSubmit: canTake ? Boolean(row.allowAnswersAfterSubmit) : false,
            }),
      });
    }

    case 'question_list_page':
    case 'question_list_all':
    case 'question_list_review': {
      if (!byExam.success) return bad();
      const paging = z.object({
        offset: z.number().int().min(0).max(MAX_EXAM_QUESTIONS).default(0),
        limit: z.number().int().min(1).max(QUESTION_BATCH_SIZE).default(QUESTION_BATCH_SIZE),
        review: z.boolean().default(false),
        revision: ms.optional(),
      }).safeParse(body);
      if (command === 'question_list_page' && !paging.success) return bad();
      const page = command === 'question_list_page' && paging.success ? paging.data : undefined;
      const loaded = await loadAuthorizedQuestions(db, byExam.data.examId, user, page);
      if (loaded.status === 404) return missing();
      if (command === 'question_list_review' || page?.review) {
        if (!loaded.isOwner) {
          return forbidden('Chỉ chủ sở hữu mới có thể xem đáp án hoặc sửa bộ đề này.');
        }
      } else if (!loaded.canTake) return forbidden('Bạn không có quyền làm bộ đề này.');
      if (page?.revision !== undefined && page.revision !== loaded.revision) {
        return c.json({ message: 'Bộ đề đã được cập nhật. Hãy tải lại câu hỏi.' }, 409);
      }
      const items = command === 'question_list_review' || page?.review ? loaded.items : withoutAnswers(loaded.items);
      return page ? c.json({ items, revision: loaded.revision,
        nextOffset: page.offset + items.length < loaded.total ? page.offset + items.length : null }) : c.json(items);
    }

    case 'stats_totals':
      return c.json(
        await db
          .prepare(`SELECT
            (SELECT count(*) FROM web_subjects WHERE owner_id = ? AND deleted_at IS NULL) AS subjects,
            count(*) AS exams,
            coalesce(sum(json_array_length(q.questions)), 0) AS questions,
            (SELECT count(*) FROM web_quiz_attempts WHERE user_id = ?) AS attempts
            ${examsFrom}
            WHERE q.owner_id = ? AND s.owner_id = ? AND ${activeExam}`)
          .bind(user, user, user, user)
          .first(),
      );

    case 'stats_recent_attempts':
      return c.json(
        (
          await db
            .prepare(`SELECT ${attemptColumns} ${attemptsFrom}
              WHERE a.user_id = ? ORDER BY a.submitted_at DESC, a.id DESC LIMIT 10`)
            .bind(user)
            .all()
        ).results,
      );

    case 'stats_avg_by_subject':
      return c.json(
        (
          await db
            .prepare(`SELECT q.subject_id AS subjectId, s.name AS subjectName,
              avg(a.correct * 10.0 / a.total) AS avgScore, count(*) AS attempts ${attemptsFrom}
              WHERE a.user_id = ? GROUP BY q.subject_id`)
            .bind(user)
            .all()
        ).results,
      );

    case 'flashcard_check': {
      const input = z.object({ examId: id, startedAt: ms, questionId: id, optionId: id }).safeParse(body);
      if (!input.success) return bad();
      const { examId, startedAt, questionId, optionId } = input.data;
      const questionIndex = /^(?:\d+:)?(\d+)$/.exec(questionId);
      if (!questionIndex || Number(questionIndex[1]) >= MAX_EXAM_QUESTIONS) return missing();
      const loaded = await loadAuthorizedQuestions(db, examId, user, { offset: Number(questionIndex[1]), limit: 1 });
      if (loaded.status === 404) return missing();
      if (!loaded.canTake) return forbidden('Bạn không còn quyền làm bộ đề này.');
      const option = loaded.items.find((q) => q.id === questionId)?.options.find((choice) => choice.id === optionId);
      if (!option) return missing();
      await db
        .prepare(`INSERT INTO web_flashcard_checks (user_id, quiz_id, started_at, question_id, correct, checked_at)
          SELECT ?, q.id, ?, ?, ?, unixepoch() ${examsFrom}
          WHERE q.id = ? AND q.revision = ? AND ${activeExam} AND ${canTakeExamSql}
          ON CONFLICT DO NOTHING`)
        .bind(user, startedAt, questionId, Number(option.isCorrect), examId, loaded.revision, user, user)
        .run();
      return c.json({ correct: option.isCorrect });
    }

    case 'session_get':
    case 'session_delete': {
      if (!byExam.success) return bad();
      const args = [user, byExam.data.examId];
      if (command === 'session_delete') {
        await db.prepare('DELETE FROM web_quiz_drafts WHERE user_id = ? AND quiz_id = ?').bind(...args).run();
        return c.json(null);
      }
      const draft = await db
        .prepare(`SELECT d.payload FROM web_quiz_drafts d
          JOIN web_quizzes q ON q.id = d.quiz_id
          JOIN web_subjects s ON s.id = q.subject_id
          WHERE d.user_id = ? AND d.quiz_id = ? AND ${activeExam} AND ${canTakeExamSql}`)
        .bind(user, byExam.data.examId, user, user)
        .first<string>('payload');
      return c.json(draft ? JSON.parse(draft) : null);
    }

    case 'session_save':
    case 'attempt_save': {
      const input = session.safeParse(body);
      if (!input.success) return bad();
      const { examId, mode, startedAt, elapsedSec, questions, answers } = input.data;
      const submission = `desktop:${examId}:${startedAt}`;
      if (command === 'attempt_save') {
        const previous = await db
          .prepare('SELECT id FROM web_quiz_attempts WHERE user_id = ? AND submission_id = ?')
          .bind(user, submission)
          .first();
        if (previous) return c.json(previous);
      }
      const known = await loadAuthorizedQuestions(db, examId, user);
      if (known.status === 404) return missing();
      if (!known.canTake) return forbidden('Bạn không còn quyền làm bộ đề này.');
      const knownById = new Map(known.items.map((q) => [q.id, q]));
      const ordered = questions.flatMap(({ id, options }) => {
        const question = knownById.get(id);
        if (!question || options.length !== question.options.length || new Set(options.map((o) => o.id)).size !== options.length) return [];
        const choices = options.flatMap(({ id }) => question.options.filter((o) => o.id === id));
        return choices.length === options.length ? [{ ...question, options: choices }] : [];
      });
      if (ordered.length !== questions.length || new Set(ordered.map((q) => q.id)).size !== ordered.length) return bad();
      if (command === 'session_save') {
        const currentIndex = z.object({ currentIndex: z.number().int().min(0).max(ordered.length - 1) }).safeParse(body);
        if (!currentIndex.success) return bad();
        const safeAnswers = Object.fromEntries(ordered.map((q) => [q.id, q.options.some((o) => o.id === answers[q.id]) ? answers[q.id] : null]));
        const draft = { ...input.data, id: examId, ...currentIndex.data, answers: safeAnswers, firstTry: {}, updatedAt: Date.now(), questions: withoutAnswers(ordered) };
        await db
          .prepare(`INSERT INTO web_quiz_drafts (user_id, quiz_id, started_at, payload)
            SELECT ?, q.id, ?, ? ${examsFrom}
            WHERE q.id = ? AND q.revision = ? AND ${activeExam} AND ${canTakeExamSql}
              AND NOT EXISTS (SELECT 1 FROM web_quiz_attempts WHERE user_id = ? AND submission_id = ?)
            ON CONFLICT(user_id, quiz_id) DO UPDATE SET started_at = excluded.started_at, payload = excluded.payload
            WHERE excluded.started_at >= web_quiz_drafts.started_at`)
          .bind(user, startedAt, JSON.stringify(draft), examId, known.revision, user, user, user, submission)
          .run();
        return c.json({ id: examId });
      }
      const checks = mode === 'flashcard'
        ? (
            await db
              .prepare(`SELECT question_id AS id, correct FROM web_flashcard_checks
                WHERE user_id = ? AND quiz_id = ? AND started_at = ?`)
              .bind(user, examId, startedAt)
              .all<{ id: string; correct: number }>()
          ).results
        : [];
      const correctFirstTry = new Set(checks.filter((row) => row.correct).map((row) => row.id));
      const records = Object.fromEntries(
        ordered.map((q) => {
          const selected = z.object({ selectedOptionId: id.nullable() }).safeParse(answers[q.id]);
          const option = q.options.find((o) => selected.success && o.id === selected.data.selectedOptionId);
          return [q.id, { selectedOptionId: option?.id ?? null, correct: mode === 'flashcard' ? correctFirstTry.has(q.id) : option?.isCorrect === true }];
        }),
      );
      const correct = Object.values(records).filter((a) => a.correct).length;
      await db.batch([
        db
          .prepare(`INSERT INTO web_quiz_attempts (id, quiz_id, user_id, submission_id, correct, total, submitted_at, detail, mode)
            SELECT ?, q.id, ?, ?, ?, ?, unixepoch(), ?, ? ${examsFrom}
            WHERE q.id = ? AND q.revision = ? AND ${activeExam} AND ${canTakeExamSql}
            ON CONFLICT DO NOTHING`)
          .bind(
            crypto.randomUUID(),
            user,
            submission,
            correct,
            ordered.length,
            JSON.stringify({ elapsedSec, questions: ordered, answers: records }),
            mode,
            examId,
            known.revision,
            user,
            user,
          ),
        db
          .prepare(`DELETE FROM web_quiz_drafts WHERE user_id = ? AND quiz_id = ? AND started_at = ?
            AND EXISTS (SELECT 1 FROM web_quiz_attempts WHERE user_id = ? AND submission_id = ?)`)
          .bind(user, examId, startedAt, user, submission),
      ]);
      const result = await db
        .prepare('SELECT id FROM web_quiz_attempts WHERE user_id = ? AND submission_id = ?')
        .bind(user, submission)
        .first();
      if (result) return c.json(result);
      const recheck = await loadAuthorizedQuestions(db, examId, user);
      if (recheck.status === 200 && !recheck.canTake) return forbidden('Bạn không còn quyền làm bộ đề này.');
      return missing();
    }

    case 'attempt_get': {
      if (!byId.success) return bad();
      const row = await db
        .prepare(`SELECT ${attemptColumns}, a.detail, ${examAllowsAnswersSql} AS canViewAnswers
          ${attemptsFrom}
          WHERE a.user_id = ? AND a.id = ?`)
        .bind(user, user, user, byId.data.id)
        .first<{ detail: string | null; correct: number; total: number; canViewAnswers: number }>();
      if (!row) return missing();
      const { detail, canViewAnswers: rawCanView, ...summary } = row;
      const parsedDetail = detail
        ? (JSON.parse(detail) as {
            questions: StoredQuestion[];
            answers: Record<string, { selectedOptionId: string | null; correct: boolean }>;
            elapsedSec: number;
          })
        : { questions: [], answers: {}, elapsedSec: 0 };
      const canViewAnswers = Boolean(rawCanView);
      return c.json({
        ...summary,
        score: toScore10(row.correct, row.total),
        elapsedSec: parsedDetail.elapsedSec,
        answers: parsedDetail.answers,
        questions: canViewAnswers ? parsedDetail.questions : withoutAnswers(parsedDetail.questions),
        answersHidden: !canViewAnswers,
      });
    }

    default: {
      const uploadResult = await examUploadCommand(db, user, command, body);
      if (uploadResult) return uploadResult;
      const shareResult = await shareCommand(db, user, command, body);
      if (shareResult) return shareResult;
      return libraryCommand(db, user, command, body);
    }
  }
});

type StoredQuestion = {
  id: string;
  content: string;
  options: { id: string; content: string; isCorrect: boolean }[];
};

async function loadAuthorizedQuestions(db: D1Database, examId: string, user: string, page?: { offset: number; limit: number }) {
  const questionsSql = page
    ? `(SELECT json_group_array(json(value)) FROM (SELECT value FROM json_each(q.questions)
        WHERE CAST(key AS INTEGER) >= ? ORDER BY CAST(key AS INTEGER) LIMIT ?))`
    : 'q.questions';
  const row = await db
    .prepare(`SELECT ${questionsSql} AS questions, json_array_length(q.questions) AS total,
      q.revision, q.owner_id AS ownerId, ${examSharedSql} AS isShared
      ${examsFrom}
      WHERE q.id = ? AND ${activeExam}`)
    .bind(...(page ? [page.offset, page.limit, user, examId] : [user, examId]))
    .first<{ questions: string; total: number; revision: number; ownerId: string | null; isShared: number }>();
  if (!row) return { status: 404 as const };
  const isOwner = row.ownerId === user;
  const canTake = isOwner || Boolean(row.isShared);
  const prefix = row.revision ? `${row.revision}:` : '';
  return {
    status: 200 as const,
    isOwner,
    canTake,
    revision: row.revision,
    total: row.total,
    items: (JSON.parse(row.questions) as QuizQuestion[]).map((q, i) => ({
      id: `${prefix}${i + (page?.offset ?? 0)}`,
      content: q.content,
      options: q.options.map((option, j) => ({ id: `${prefix}${i + (page?.offset ?? 0)}-${j}`, ...option })),
    })),
  };
}

function withoutAnswers(questions: StoredQuestion[]) {
  return questions.map((q) => ({ ...q, options: q.options.map((option) => ({ ...option, isCorrect: false })) }));
}

export default app;
