import { z } from 'zod';
import { examInput } from './quizzes';
import { normalizeSearch } from './search';

export const id = z.string().min(1).max(800);
export const ms = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const name = z.string().trim().min(1).max(100);
const icon = z.string().regex(/^[a-z0-9_*-]+\.(svg|png)$/i).max(100);
const kind = z.enum(['subject', 'exam']);
const bad = () => Response.json({ message: 'Dữ liệu không hợp lệ.' }, { status: 400 });
const forbidden = (message = 'Bạn không có quyền thực hiện thao tác này.') =>
  Response.json({ message }, { status: 403 });
const missing = () => Response.json({ message: 'Mục này đã thay đổi hoặc không còn tồn tại.' }, { status: 404 });

export const subjectColumns = `s.id, s.name, s.icon, s.created_at AS createdAt,
  (SELECT count(*) FROM web_quizzes q WHERE q.subject_id = s.id AND q.owner_id = s.owner_id AND q.deleted_at IS NULL) AS examCount,
  (SELECT coalesce(sum(json_array_length(q.questions)), 0) FROM web_quizzes q WHERE q.subject_id = s.id AND q.owner_id = s.owner_id AND q.deleted_at IS NULL) AS questionCount`;
export const examColumns = `q.id, q.subject_id AS subjectId, q.title, json_array_length(q.questions) AS questionCount,
  q.created_at * 1000 AS createdAt, q.updated_at AS updatedAt`;
export const activeExam = 'q.deleted_at IS NULL AND s.deleted_at IS NULL';

export const subjectOwnerShareMetaSql = `
  (SELECT count(*) FROM web_shares sh JOIN users ru ON ru.id = sh.recipient_id AND ru.active = 1
   WHERE sh.target_kind = 'subject' AND sh.target_id = s.id AND sh.owner_id = s.owner_id) AS sharedCount,
  EXISTS (SELECT 1 FROM web_shares sh
   WHERE sh.target_kind = 'subject' AND sh.target_id = s.id AND sh.owner_id = s.owner_id AND sh.recipient_key = '*') AS sharedAll`;

export const examOwnerShareMetaSql = `
  (SELECT count(*) FROM web_shares sh JOIN users ru ON ru.id = sh.recipient_id AND ru.active = 1
   WHERE sh.target_kind = 'exam' AND sh.target_id = q.id AND sh.owner_id = q.owner_id) AS sharedCount,
  EXISTS (SELECT 1 FROM web_shares sh
   WHERE sh.target_kind = 'exam' AND sh.target_id = q.id AND sh.owner_id = q.owner_id AND sh.recipient_key = '*') AS sharedAll`;

type OwnedSubjectRow = {
  id: string;
  name: string;
  icon: string;
  createdAt: number;
  examCount: number;
  questionCount: number;
  sharedCount: number;
  sharedAll: number;
};

type OwnedExamRow = {
  id: string;
  subjectId: string;
  title: string;
  questionCount: number;
  createdAt: number;
  updatedAt: number;
  sharedCount: number;
  sharedAll: number;
};

export function mapOwnedSubject(row: OwnedSubjectRow) {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    createdAt: row.createdAt,
    examCount: Number(row.examCount),
    questionCount: Number(row.questionCount),
    isOwner: true,
    sharedCount: Number(row.sharedCount),
    sharedAll: Boolean(row.sharedAll),
  };
}

export function mapOwnedExam(row: OwnedExamRow) {
  return {
    id: row.id,
    subjectId: row.subjectId,
    title: row.title,
    questionCount: Number(row.questionCount),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    isOwner: true,
    canPractice: true,
    sharedCount: Number(row.sharedCount),
    sharedAll: Boolean(row.sharedAll),
  };
}

export function page<T extends { id: string }>(rows: T[], limit: number, field: keyof T) {
  const last = rows[limit - 1];
  return { items: rows.slice(0, limit), nextCursor: rows.length > limit ? { id: last.id, [field]: last[field] } : null };
}

async function activeSubjectOwnedByOther(db: D1Database, subjectId: string, user: string) {
  const row = await db
    .prepare('SELECT owner_id AS ownerId FROM web_subjects WHERE id = ? AND deleted_at IS NULL')
    .bind(subjectId)
    .first<{ ownerId: string | null }>();
  return Boolean(row && row.ownerId !== user);
}

async function activeExamOwnedByOther(db: D1Database, examId: string, user: string) {
  const row = await db
    .prepare(`SELECT q.owner_id AS ownerId FROM web_quizzes q
      JOIN web_subjects s ON s.id = q.subject_id
      WHERE q.id = ? AND ${activeExam}`)
    .bind(examId)
    .first<{ ownerId: string | null }>();
  return Boolean(row && row.ownerId !== user);
}

export async function libraryCommand(db: D1Database, user: string, command: string, body: unknown) {
  switch (command) {
    case 'subject_create':
    case 'subject_rename': {
      const input = z.object({ id: id.optional(), name, icon: icon.optional() }).safeParse(body);
      if (!input.success) return bad();
      const item = input.data;
      if (command === 'subject_rename' && !item.id) return bad();
      const key = command === 'subject_create' ? crypto.randomUUID() : item.id!;
      const nameSearch = normalizeSearch(item.name);
      const statement = command === 'subject_create'
        ? db.prepare('INSERT INTO web_subjects (id, name, name_search, icon, created_at, owner_id) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(key, item.name, nameSearch, item.icon ?? 'acorn_seed.svg', Date.now(), user)
        : db.prepare('UPDATE web_subjects SET name = ?, name_search = ?, icon = coalesce(?, icon) WHERE id = ? AND owner_id = ? AND deleted_at IS NULL')
          .bind(item.name, nameSearch, item.icon ?? null, key, user);
      const result = await statement.run();
      if (!result.meta.changes) {
        if (command === 'subject_rename' && await activeSubjectOwnedByOther(db, key, user)) {
          return forbidden('Bạn không có quyền đổi tên môn học này.');
        }
        return missing();
      }
      const createdOrUpdated = await db
        .prepare(`SELECT ${subjectColumns}, ${subjectOwnerShareMetaSql} FROM web_subjects s WHERE s.id = ? AND s.owner_id = ?`)
        .bind(key, user)
        .first<OwnedSubjectRow>();
      return createdOrUpdated ? Response.json(mapOwnedSubject(createdOrUpdated)) : missing();
    }

    case 'subject_soft_delete':
    case 'exam_soft_delete': {
      const input = z.object({ id }).safeParse(body);
      if (!input.success) return bad();
      const targetId = input.data.id;
      const statement = command === 'subject_soft_delete'
        ? db.prepare('UPDATE web_subjects SET deleted_at = ? WHERE id = ? AND owner_id = ? AND deleted_at IS NULL')
          .bind(Date.now(), targetId, user)
        : db.prepare(`UPDATE web_quizzes AS q SET deleted_at = ?, archived = 1
            WHERE q.id = ? AND q.owner_id = ? AND q.deleted_at IS NULL
            AND EXISTS (SELECT 1 FROM web_subjects s WHERE s.id = q.subject_id AND s.owner_id = ? AND s.deleted_at IS NULL)`)
          .bind(Date.now(), targetId, user, user);
      const result = await statement.run();
      if (!result.meta.changes) {
        if (command === 'subject_soft_delete' && await activeSubjectOwnedByOther(db, targetId, user)) {
          return forbidden('Bạn không có quyền xóa môn học này.');
        }
        if (command === 'exam_soft_delete' && await activeExamOwnedByOther(db, targetId, user)) {
          return forbidden('Bạn không có quyền xóa bộ đề này.');
        }
        return missing();
      }
      return Response.json(null);
    }

    case 'exam_create':
    case 'exam_update':
    case 'exam_rename': {
      const input = z.object({
        id: id.optional(),
        subjectId: id.optional(),
        input: examInput.optional(),
        title: z.string().trim().min(1).max(180).optional(),
      }).safeParse(body);
      if (!input.success) return Response.json({ message: input.error.issues.map((issue) =>
        `${issue.path.join('.')}: ${issue.message}`).join('; ') }, { status: 400 });
      const item = input.data;
      const now = Date.now();
      const key = command === 'exam_create' ? crypto.randomUUID() : item.id;
      if (!key) return bad();
      const readExam = () =>
        db
          .prepare(`SELECT ${examColumns}, ${examOwnerShareMetaSql} FROM web_quizzes q WHERE q.id = ? AND q.owner_id = ?`)
          .bind(key, user)
          .first<OwnedExamRow>();

      if (command === 'exam_create') {
        if (!item.subjectId || !item.input) return bad();
        const result = await db
          .prepare(`INSERT INTO web_quizzes (id, subject, subject_id, owner_id, title, title_search, questions, created_at, updated_at)
            SELECT ?, s.name, s.id, s.owner_id, ?, ?, ?, ?, ?
            FROM web_subjects s WHERE s.id = ? AND s.owner_id = ? AND s.deleted_at IS NULL`)
          .bind(
            key,
            item.input.title,
            normalizeSearch(item.input.title),
            JSON.stringify(item.input.questions),
            Math.floor(now / 1000),
            now,
            item.subjectId,
            user,
          )
          .run();
        if (!result.meta.changes) {
          if (await activeSubjectOwnedByOther(db, item.subjectId, user)) {
            return forbidden('Bạn không có quyền thêm bộ đề vào môn học này.');
          }
          return missing();
        }
        const created = await readExam();
        return created ? Response.json(mapOwnedExam(created)) : missing();
      }

      const ownedActive = `q.id = ? AND q.owner_id = ? AND q.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM web_subjects s WHERE s.id = q.subject_id AND s.owner_id = ? AND s.deleted_at IS NULL)`;

      if (command === 'exam_rename') {
        if (!item.title) return bad();
        const result = await db
          .prepare(`UPDATE web_quizzes AS q SET title = ?, title_search = ?, updated_at = ? WHERE ${ownedActive}`)
          .bind(item.title, normalizeSearch(item.title), now, key, user, user)
          .run();
        if (!result.meta.changes) {
          if (await activeExamOwnedByOther(db, key, user)) {
            return forbidden('Bạn không có quyền đổi tên bộ đề này.');
          }
          return missing();
        }
        const updated = await readExam();
        return updated ? Response.json(mapOwnedExam(updated)) : missing();
      }

      if (!item.input) return bad();
      const [update] = await db.batch([
        db
          .prepare(`UPDATE web_quizzes AS q SET title = ?, title_search = ?, questions = ?, updated_at = ?, revision = revision + 1 WHERE ${ownedActive}`)
          .bind(item.input.title, normalizeSearch(item.input.title), JSON.stringify(item.input.questions), now, key, user, user),
        db
          .prepare(`DELETE FROM web_quiz_drafts WHERE quiz_id = ? AND EXISTS (SELECT 1 FROM web_quizzes q WHERE q.updated_at = ? AND ${ownedActive})`)
          .bind(key, now, key, user, user),
      ]);
      if (!update.meta.changes) {
        if (await activeExamOwnedByOther(db, key, user)) {
          return forbidden('Bạn không có quyền sửa bộ đề này.');
        }
        return missing();
      }
      const updated = await readExam();
      return updated ? Response.json(mapOwnedExam(updated)) : missing();
    }

    case 'trash_list': {
      const input = z.object({ kind, limit: z.number().int().min(1).max(100).default(30), cursor: z.object({ id, deletedAt: ms }).nullish() }).safeParse(body);
      if (!input.success) return bad();
      const { limit, cursor, kind: type } = input.data;
      const rows = type === 'subject'
        ? await db
            .prepare(`SELECT id, name, 'subject' AS kind, deleted_at AS deletedAt FROM web_subjects
              WHERE owner_id = ? AND deleted_at IS NOT NULL AND (deleted_at, id) < (?, ?)
              ORDER BY deleted_at DESC, id DESC LIMIT ?`)
            .bind(user, cursor?.deletedAt ?? Number.MAX_SAFE_INTEGER, cursor?.id ?? '', limit + 1)
            .all<{ id: string; deletedAt: number }>()
        : await db
            .prepare(`SELECT q.id, q.title AS name, s.name AS parentName, 'exam' AS kind, q.deleted_at AS deletedAt
              FROM web_quizzes q JOIN web_subjects s ON s.id = q.subject_id AND s.owner_id = ? AND s.deleted_at IS NULL
              WHERE q.owner_id = ? AND q.deleted_at IS NOT NULL AND (q.deleted_at, q.id) < (?, ?)
              ORDER BY q.deleted_at DESC, q.id DESC LIMIT ?`)
            .bind(user, user, cursor?.deletedAt ?? Number.MAX_SAFE_INTEGER, cursor?.id ?? '', limit + 1)
            .all<{ id: string; deletedAt: number }>();
      return Response.json(page(rows.results, limit, 'deletedAt'));
    }

    case 'trash_restore':
    case 'trash_purge': {
      const input = z.object({ kind, id }).safeParse(body);
      if (!input.success) return bad();
      const subject = input.data.kind === 'subject';
      const restore = command === 'trash_restore';
      const statement = subject
        ? db
            .prepare(`${restore ? 'UPDATE web_subjects SET deleted_at = NULL' : 'DELETE FROM web_subjects'}
              WHERE id = ? AND owner_id = ? AND deleted_at IS NOT NULL`)
            .bind(input.data.id, user)
        : db
            .prepare(`${restore ? 'UPDATE web_quizzes AS q SET deleted_at = NULL, archived = 0' : 'DELETE FROM web_quizzes AS q'}
              WHERE q.id = ? AND q.owner_id = ? AND q.deleted_at IS NOT NULL
              AND EXISTS (SELECT 1 FROM web_subjects s WHERE s.id = q.subject_id AND s.owner_id = ? AND s.deleted_at IS NULL)`)
            .bind(input.data.id, user, user);
      const result = await statement.run();
      return result.meta.changes ? Response.json(null) : missing();
    }

    default:
      return Response.json({ message: 'Không tìm thấy thao tác.' }, { status: 404 });
  }
}
