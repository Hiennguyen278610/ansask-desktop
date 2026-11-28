import { z } from 'zod';
import { activeExam, examColumns, id, subjectColumns } from './library';
import { normalizeSearch } from './search';

export const subjectSharedSql = `EXISTS (
  SELECT 1 FROM web_shares sh
  WHERE sh.target_kind = 'subject'
    AND sh.target_id = s.id
    AND sh.owner_id = s.owner_id
    AND sh.recipient_key IN (?, '*')
)`;

export const examSharedSql = `EXISTS (
  SELECT 1 FROM web_shares sh
  WHERE sh.owner_id = q.owner_id
    AND sh.recipient_key IN (?, '*')
    AND (
      (sh.target_kind = 'exam' AND sh.target_id = q.id)
      OR (sh.target_kind = 'subject' AND sh.target_id = q.subject_id)
    )
)`;

export const canTakeExamSql = `(q.owner_id = ? OR ${examSharedSql})`;

export const examAllowsAnswersSql = `(
  q.owner_id = ?
  OR (
    q.deleted_at IS NULL AND s.deleted_at IS NULL
    AND EXISTS (
      SELECT 1 FROM web_shares sh
      WHERE sh.owner_id = q.owner_id
        AND sh.recipient_key IN (?, '*')
        AND sh.allow_answers = 1
        AND (
          (sh.target_kind = 'exam' AND sh.target_id = q.id)
          OR (sh.target_kind = 'subject' AND sh.target_id = q.subject_id)
        )
    )
  )
)`;

const shareKind = z.enum(['subject', 'exam']);
const shareGetSchema = z.object({ kind: shareKind, id });
const shareSetSchema = z.object({
  kind: shareKind,
  id,
  shareAll: z.boolean(),
  allowAnswers: z.boolean(),
  recipientIds: z.array(id).max(100),
});
const sharedListSchema = z.object({ query: z.string().max(200).optional() }).optional();

const bad = (message = 'Dữ liệu không hợp lệ.') => Response.json({ message }, { status: 400 });
const forbidden = (message = 'Bạn không có quyền chia sẻ mục này.') => Response.json({ message }, { status: 403 });
const missing = () => Response.json({ message: 'Mục này đã thay đổi hoặc không còn tồn tại.' }, { status: 404 });

export function normalizeShareConfig(input: {
  shareAll: boolean;
  allowAnswers: boolean;
  recipientIds: string[];
  ownerId: string;
}):
  | { ok: true; shareAll: boolean; allowAnswers: boolean; recipientIds: string[] }
  | { ok: false; message: string } {
  const uniqueRecipients = input.shareAll ? [] : Array.from(new Set(input.recipientIds));
  if (!input.shareAll && uniqueRecipients.includes(input.ownerId)) {
    return { ok: false, message: 'Không thể tự chia sẻ cho chính mình.' };
  }
  if (uniqueRecipients.length > 100) {
    return { ok: false, message: 'Tối đa 100 tài khoản nhận chia sẻ.' };
  }
  const isSharing = input.shareAll || uniqueRecipients.length > 0;
  return {
    ok: true,
    shareAll: input.shareAll,
    allowAnswers: isSharing && input.allowAnswers,
    recipientIds: uniqueRecipients,
  };
}

async function checkOwnedActiveTarget(
  db: D1Database,
  kind: 'subject' | 'exam',
  targetId: string,
  user: string,
): Promise<'ok' | 'forbidden' | 'missing'> {
  const row = kind === 'subject'
    ? await db
        .prepare('SELECT owner_id AS ownerId FROM web_subjects WHERE id = ? AND deleted_at IS NULL')
        .bind(targetId)
        .first<{ ownerId: string | null }>()
    : await db
        .prepare(`SELECT q.owner_id AS ownerId FROM web_quizzes q
          JOIN web_subjects s ON s.id = q.subject_id
          WHERE q.id = ? AND ${activeExam}`)
        .bind(targetId)
        .first<{ ownerId: string | null }>();
  if (!row) return 'missing';
  return row.ownerId === user ? 'ok' : 'forbidden';
}

type SharedSubjectRow = {
  id: string;
  name: string;
  icon: string;
  createdAt: number;
  examCount: number;
  questionCount: number;
  ownerUsername: string;
  allowAnswersAfterSubmit: number;
};

type SharedExamRow = {
  id: string;
  subjectId: string;
  subjectName: string;
  title: string;
  questionCount: number;
  createdAt: number;
  updatedAt: number;
  ownerUsername: string;
  allowAnswersAfterSubmit: number;
};

export async function shareCommand(
  db: D1Database,
  user: string,
  command: string,
  body: unknown,
): Promise<Response | null> {
  switch (command) {
    case 'share_recipients': {
      const list = await db
        .prepare('SELECT id, username FROM users WHERE active = 1 AND id <> ? ORDER BY username')
        .bind(user)
        .all<{ id: string; username: string }>();
      return Response.json(list.results);
    }

    case 'share_get': {
      const parsed = shareGetSchema.safeParse(body);
      if (!parsed.success) return bad();
      const { kind, id: targetId } = parsed.data;
      const access = await checkOwnedActiveTarget(db, kind, targetId, user);
      if (access === 'missing') return missing();
      if (access === 'forbidden') return forbidden();

      const rows = (
        await db
          .prepare(`SELECT sh.recipient_key AS recipientKey, sh.recipient_id AS recipientId, sh.allow_answers AS allowAnswers
            FROM web_shares sh
            LEFT JOIN users u ON u.id = sh.recipient_id
            WHERE sh.target_kind = ? AND sh.target_id = ? AND sh.owner_id = ?
              AND (sh.recipient_key = '*' OR (u.id IS NOT NULL AND u.active = 1))
            ORDER BY u.username`)
          .bind(kind, targetId, user)
          .all<{ recipientKey: string; recipientId: string | null; allowAnswers: number }>()
      ).results;

      const shareAll = rows.some((r) => r.recipientKey === '*');
      const recipientIds = shareAll
        ? []
        : rows.filter((r) => r.recipientId !== null).map((r) => r.recipientId!);
      const allowAnswers = (shareAll || recipientIds.length > 0) && rows.some((r) => r.allowAnswers === 1);
      return Response.json({ shareAll, allowAnswers, recipientIds });
    }

    case 'share_set': {
      const parsed = shareSetSchema.safeParse(body);
      if (!parsed.success) return bad();
      const { kind, id: targetId } = parsed.data;
      const access = await checkOwnedActiveTarget(db, kind, targetId, user);
      if (access === 'missing') return missing();
      if (access === 'forbidden') return forbidden();

      const normalized = normalizeShareConfig({
        shareAll: parsed.data.shareAll,
        allowAnswers: parsed.data.allowAnswers,
        recipientIds: parsed.data.recipientIds,
        ownerId: user,
      });
      if (!normalized.ok) return bad(normalized.message);

      if (!normalized.shareAll && normalized.recipientIds.length > 0) {
        let validCount = 0;
        for (let i = 0; i < normalized.recipientIds.length; i += 50) {
          const chunk = normalized.recipientIds.slice(i, i + 50);
          const placeholders = chunk.map(() => '?').join(', ');
          const count = await db
            .prepare(`SELECT count(*) AS total FROM users WHERE active = 1 AND id <> ? AND id IN (${placeholders})`)
            .bind(user, ...chunk)
            .first<number>('total');
          validCount += Number(count ?? 0);
        }
        if (validCount !== normalized.recipientIds.length) {
          return bad('Có tài khoản không tồn tại hoặc đã bị khóa.');
        }
      }

      const now = Date.now();
      const allowBit = Number(normalized.allowAnswers);
      const statements: D1PreparedStatement[] = [
        db
          .prepare('DELETE FROM web_shares WHERE target_kind = ? AND target_id = ? AND owner_id = ?')
          .bind(kind, targetId, user),
      ];

      const insertForTarget = (recipientKey: string, recipientId: string | null) => {
        if (kind === 'subject') {
          return recipientId === null
            ? db
                .prepare(`INSERT INTO web_shares (target_kind, target_id, owner_id, recipient_key, recipient_id, allow_answers, created_at)
                  SELECT 'subject', s.id, s.owner_id, '*', NULL, ?, ?
                  FROM web_subjects s
                  WHERE s.id = ? AND s.owner_id = ? AND s.deleted_at IS NULL`)
                .bind(allowBit, now, targetId, user)
            : db
                .prepare(`INSERT INTO web_shares (target_kind, target_id, owner_id, recipient_key, recipient_id, allow_answers, created_at)
                  SELECT 'subject', s.id, s.owner_id, u.id, u.id, ?, ?
                  FROM web_subjects s JOIN users u ON u.id = ? AND u.active = 1 AND u.id <> s.owner_id
                  WHERE s.id = ? AND s.owner_id = ? AND s.deleted_at IS NULL`)
                .bind(allowBit, now, recipientId, targetId, user);
        }
        return recipientId === null
          ? db
              .prepare(`INSERT INTO web_shares (target_kind, target_id, owner_id, recipient_key, recipient_id, allow_answers, created_at)
                SELECT 'exam', q.id, q.owner_id, '*', NULL, ?, ?
                FROM web_quizzes q JOIN web_subjects s ON s.id = q.subject_id
                WHERE q.id = ? AND q.owner_id = ? AND s.owner_id = ? AND ${activeExam}`)
              .bind(allowBit, now, targetId, user, user)
          : db
              .prepare(`INSERT INTO web_shares (target_kind, target_id, owner_id, recipient_key, recipient_id, allow_answers, created_at)
                SELECT 'exam', q.id, q.owner_id, u.id, u.id, ?, ?
                FROM web_quizzes q JOIN web_subjects s ON s.id = q.subject_id
                JOIN users u ON u.id = ? AND u.active = 1 AND u.id <> q.owner_id
                WHERE q.id = ? AND q.owner_id = ? AND s.owner_id = ? AND ${activeExam}`)
              .bind(allowBit, now, recipientId, targetId, user, user);
      };

      if (normalized.shareAll) {
        statements.push(insertForTarget('*', null));
      } else {
        for (const rid of normalized.recipientIds) {
          statements.push(insertForTarget(rid, rid));
        }
      }

      const results = await db.batch(statements);
      if (normalized.shareAll && results[1]?.meta.changes === 0) {
        return missing();
      }
      if (!normalized.shareAll && normalized.recipientIds.length > 0 && results[1]?.meta.changes === 0) {
        return missing();
      }

      return Response.json({
        shareAll: normalized.shareAll,
        allowAnswers: normalized.allowAnswers,
        recipientIds: normalized.recipientIds,
      });
    }

    case 'shared_list': {
      const parsed = sharedListSchema.safeParse(body);
      if (!parsed.success) return bad();
      const search = normalizeSearch(parsed.data?.query ?? '');

      const [subjectsRes, examsRes] = await db.batch([
        db
          .prepare(`SELECT ${subjectColumns}, u.username AS ownerUsername,
            EXISTS (
              SELECT 1 FROM web_shares sh2
              WHERE sh2.target_kind = 'subject' AND sh2.target_id = s.id AND sh2.owner_id = s.owner_id
                AND sh2.recipient_key IN (?, '*') AND sh2.allow_answers = 1
            ) AS allowAnswersAfterSubmit,
            max(sh.created_at) AS sharedAt
          FROM web_subjects s
          JOIN users u ON u.id = s.owner_id
          JOIN web_shares sh ON sh.target_kind = 'subject' AND sh.target_id = s.id AND sh.owner_id = s.owner_id
          WHERE s.deleted_at IS NULL
            AND s.owner_id <> ?
            AND sh.recipient_key IN (?, '*')
            AND instr(coalesce(nullif(s.name_search, ''), lower(s.name)), ?) > 0
          GROUP BY s.id
          ORDER BY sharedAt DESC, s.created_at DESC, s.id DESC
          LIMIT 200`)
          .bind(user, user, user, search),
        db
          .prepare(`SELECT ${examColumns}, s.name AS subjectName, u.username AS ownerUsername,
            EXISTS (
              SELECT 1 FROM web_shares sh2
              WHERE sh2.target_kind = 'exam' AND sh2.target_id = q.id AND sh2.owner_id = q.owner_id
                AND sh2.recipient_key IN (?, '*') AND sh2.allow_answers = 1
            ) AS allowAnswersAfterSubmit,
            max(sh.created_at) AS sharedAt
          FROM web_quizzes q
          JOIN web_subjects s ON s.id = q.subject_id
          JOIN users u ON u.id = q.owner_id
          JOIN web_shares sh ON sh.target_kind = 'exam' AND sh.target_id = q.id AND sh.owner_id = q.owner_id
          WHERE ${activeExam}
            AND q.owner_id = s.owner_id
            AND q.owner_id <> ?
            AND sh.recipient_key IN (?, '*')
            AND NOT EXISTS (
              SELECT 1 FROM web_shares shs
              WHERE shs.target_kind = 'subject' AND shs.target_id = q.subject_id AND shs.owner_id = q.owner_id
                AND shs.recipient_key IN (?, '*')
            )
            AND (
              instr(coalesce(nullif(q.title_search, ''), lower(q.title)), ?) > 0
              OR instr(coalesce(nullif(s.name_search, ''), lower(s.name)), ?) > 0
            )
          GROUP BY q.id
          ORDER BY sharedAt DESC, q.created_at DESC, q.id DESC
          LIMIT 200`)
          .bind(user, user, user, user, search, search),
      ]);

      const subjects = ((subjectsRes.results ?? []) as SharedSubjectRow[]).map((row) => ({
        id: row.id,
        name: row.name,
        icon: row.icon,
        createdAt: row.createdAt,
        examCount: Number(row.examCount),
        questionCount: Number(row.questionCount),
        isOwner: false,
        ownerUsername: row.ownerUsername,
        allowAnswersAfterSubmit: Boolean(row.allowAnswersAfterSubmit),
      }));

      const exams = ((examsRes.results ?? []) as SharedExamRow[]).map((row) => ({
        id: row.id,
        subjectId: row.subjectId,
        subjectName: row.subjectName,
        title: row.title,
        questionCount: Number(row.questionCount),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        isOwner: false,
        canPractice: true,
        ownerUsername: row.ownerUsername,
        allowAnswersAfterSubmit: Boolean(row.allowAnswersAfterSubmit),
      }));

      return Response.json({ subjects, exams });
    }

    default:
      return null;
  }
}
