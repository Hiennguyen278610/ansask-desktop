import { z } from 'zod';
import { MAX_EXAM_BYTES, MAX_EXAM_QUESTIONS, MAX_QUESTION_BATCH_BYTES, QUESTION_BATCH_SIZE } from '../src/domain/exam-limits';
import { id } from './library';
import { question } from './quizzes';
import { normalizeSearch } from './search';

const uploadId = z.string().uuid();
const keySchema = z.object({ uploadId });
const beginSchema = z.object({
  uploadId,
  id: id.optional(),
  subjectId: id.optional(),
  title: z.string().trim().min(1).max(180),
  total: z.number().int().min(1).max(MAX_EXAM_QUESTIONS),
}).refine((value) => Boolean(value.id) !== Boolean(value.subjectId));
const chunkSchema = z.object({
  uploadId,
  offset: z.number().int().min(0).max(MAX_EXAM_QUESTIONS - 1),
  questions: z.array(question).min(1).max(QUESTION_BATCH_SIZE),
});
type Upload = {
  id: string; owner_id: string; exam_id: string; subject_id: string; title: string;
  expected_revision: number | null; expected_updated_at: number | null; total: number; received: number; bytes: number;
  expires_at: number; result: string | null;
};
const error = (message: string, status = 400) => Response.json({ message }, { status });
const conflict = () => error('Bộ đề hoặc thứ tự gửi đã thay đổi. Hãy lưu lại bộ đề.', 409);
const progress = (upload: Upload) => Response.json({ uploadId: upload.id, received: upload.received, total: upload.total });

export async function examUploadCommand(db: D1Database, user: string, command: string, body: unknown): Promise<Response | null> {
  if (!['exam_upload_begin', 'exam_upload_chunk', 'exam_upload_commit', 'exam_upload_cancel'].includes(command)) return null;
  const timestamp = Date.now();
  if (command === 'exam_upload_begin') {
    const parsed = beginSchema.safeParse(body);
    if (!parsed.success) return error(`Bộ đề cần tên hợp lệ và từ 1 đến ${MAX_EXAM_QUESTIONS} câu hỏi.`);
    const input = parsed.data;
    await db.prepare('DELETE FROM web_exam_uploads WHERE owner_id = ? AND expires_at <= ?').bind(user, timestamp).run();
    const existing = await db.prepare('SELECT * FROM web_exam_uploads WHERE id = ? AND owner_id = ?')
      .bind(input.uploadId, user).first<Upload>();
    if (existing) {
      if (existing.title !== input.title || existing.total !== input.total
        || (input.id ? existing.exam_id !== input.id || existing.expected_revision === null
          : existing.subject_id !== input.subjectId || existing.expected_revision !== null)) return conflict();
      return progress(existing);
    }
    const target = input.id
      ? await db.prepare(`SELECT q.subject_id AS subjectId, q.revision, q.updated_at AS updatedAt, q.title AS originalTitle FROM web_quizzes q
          JOIN web_subjects s ON s.id = q.subject_id
          WHERE q.id = ? AND q.owner_id = ? AND s.owner_id = ? AND q.deleted_at IS NULL AND s.deleted_at IS NULL`)
        .bind(input.id, user, user).first<{ subjectId: string; revision: number; updatedAt: number; originalTitle: string }>()
      : await db.prepare('SELECT id AS subjectId, NULL AS revision, NULL AS updatedAt, NULL AS originalTitle FROM web_subjects WHERE id = ? AND owner_id = ? AND deleted_at IS NULL')
        .bind(input.subjectId, user).first<{ subjectId: string; revision: null; updatedAt: null; originalTitle: null }>();
    if (!target) return error('Không tìm thấy môn học/bộ đề hoặc bạn không có quyền chỉnh sửa.', 403);
    const pending = await db.prepare('SELECT count(*) AS count FROM web_exam_uploads WHERE owner_id = ? AND result IS NULL')
      .bind(user).first<number>('count');
    if ((pending ?? 0) >= 10) return error('Có quá nhiều lượt gửi chưa hoàn tất. Hãy thử lại sau.', 429);
    await db.prepare(`INSERT INTO web_exam_uploads (id, owner_id, exam_id, subject_id, title, expected_revision, expected_updated_at, expected_title, total, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
      .bind(input.uploadId, user, input.id ?? crypto.randomUUID(), target.subjectId, input.title, target.revision, target.updatedAt, target.originalTitle, input.total, timestamp + 3_600_000).run();
    const created = await db.prepare('SELECT * FROM web_exam_uploads WHERE id = ? AND owner_id = ?').bind(input.uploadId, user).first<Upload>();
    return created ? progress(created) : conflict();
  }

  const key = keySchema.safeParse(body);
  if (!key.success) return error('Mã lượt gửi không hợp lệ.');
  const upload = await db.prepare('SELECT * FROM web_exam_uploads WHERE id = ? AND owner_id = ? AND expires_at > ?')
    .bind(key.data.uploadId, user, timestamp).first<Upload>();
  if (!upload) return error('Lượt gửi đã hết hạn hoặc không tồn tại. Hãy lưu lại bộ đề.', 404);
  if (command === 'exam_upload_cancel') {
    await db.prepare('DELETE FROM web_exam_uploads WHERE id = ? AND owner_id = ? AND result IS NULL').bind(upload.id, user).run();
    return Response.json(null);
  }
  if (command === 'exam_upload_chunk') {
    const parsed = chunkSchema.safeParse(body);
    if (!parsed.success) return error(`Mỗi lượt cần 1–${QUESTION_BATCH_SIZE} câu, mỗi câu có 2–8 lựa chọn và đúng một đáp án đúng.`);
    if (upload.result) return conflict();
    const { offset, questions } = parsed.data;
    const payload = JSON.stringify(questions);
    const bytes = new TextEncoder().encode(payload).byteLength;
    const additionalBytes = bytes - 2 + (offset > 0 ? 1 : 0);
    if (bytes > MAX_QUESTION_BATCH_BYTES) return error('Lượt gửi quá lớn, hãy chia thành đợt nhỏ hơn.', 413);
    const previous = await db.prepare('SELECT payload FROM web_exam_upload_chunks WHERE upload_id = ? AND offset = ?')
      .bind(upload.id, offset).first<string>('payload');
    if (previous !== null) return previous === payload ? progress(upload) : conflict();
    if (offset !== upload.received || offset + questions.length > upload.total) return conflict();
    if (upload.bytes + additionalBytes > MAX_EXAM_BYTES) return error('Nội dung bộ đề quá lớn (tối đa 1,4 MB).', 413);
    await db.batch([
      db.prepare(`INSERT INTO web_exam_upload_chunks (upload_id, offset, payload)
          SELECT id, ?, ? FROM web_exam_uploads WHERE id = ? AND owner_id = ? AND received = ?
          AND result IS NULL AND expires_at > ? AND bytes + ? <= ? ON CONFLICT DO NOTHING`)
        .bind(offset, payload, upload.id, user, offset, timestamp, additionalBytes, MAX_EXAM_BYTES),
      db.prepare(`UPDATE web_exam_uploads SET received = received + ?, bytes = bytes + ?
          WHERE id = ? AND owner_id = ? AND received = ? AND result IS NULL AND expires_at > ?
          AND EXISTS (SELECT 1 FROM web_exam_upload_chunks WHERE upload_id = ? AND offset = ? AND payload = ?)`)
        .bind(questions.length, additionalBytes, upload.id, user, offset, timestamp, upload.id, offset, payload),
    ]);
    const updated = await db.prepare('SELECT * FROM web_exam_uploads WHERE id = ? AND owner_id = ?').bind(upload.id, user).first<Upload>();
    const saved = await db.prepare('SELECT payload FROM web_exam_upload_chunks WHERE upload_id = ? AND offset = ?')
      .bind(upload.id, offset).first<string>('payload');
    return updated && saved === payload ? progress(updated) : conflict();
  }

  if (upload.result) return Response.json(JSON.parse(upload.result));
  if (upload.received !== upload.total) return error(`Chưa nhận đủ câu hỏi (${upload.received}/${upload.total}).`, 409);
  // SQLite assembles already validated chunks. No 500-question parse/validation in the Worker.
  const assembled = `(SELECT json_group_array(json(value)) FROM (
    SELECT j.value FROM web_exam_upload_chunks c, json_each(c.payload) j
    WHERE c.upload_id = u.id ORDER BY c.offset, CAST(j.key AS INTEGER)))`;
  const ready = 'u.id = ? AND u.owner_id = ? AND u.result IS NULL AND u.received = u.total AND u.expires_at > ?';
  const write = upload.expected_revision === null
    ? db.prepare(`INSERT INTO web_quizzes (id, subject, subject_id, owner_id, title, title_search, questions, created_at, updated_at)
        SELECT u.exam_id, s.name, s.id, u.owner_id, u.title, ?, ${assembled}, ?, ?
        FROM web_exam_uploads u JOIN web_subjects s ON s.id = u.subject_id
        WHERE ${ready} AND s.owner_id = u.owner_id AND s.deleted_at IS NULL ON CONFLICT DO NOTHING`)
      .bind(normalizeSearch(upload.title), Math.floor(timestamp / 1000), timestamp, upload.id, user, timestamp)
    : db.prepare(`UPDATE web_quizzes AS q SET title = u.title, title_search = ?, questions = ${assembled},
        updated_at = ?, revision = revision + 1 FROM web_exam_uploads u
        WHERE ${ready} AND q.id = u.exam_id AND q.owner_id = u.owner_id AND q.revision = u.expected_revision
        AND q.updated_at = u.expected_updated_at AND q.title = u.expected_title
        AND q.deleted_at IS NULL AND EXISTS (SELECT 1 FROM web_subjects s
          WHERE s.id = q.subject_id AND s.owner_id = u.owner_id AND s.deleted_at IS NULL)`)
      .bind(normalizeSearch(upload.title), timestamp, upload.id, user, timestamp);
  // changes() couples the receipt to the preceding write in the same D1 transaction.
  await db.batch([
    write,
    db.prepare(`UPDATE web_exam_uploads SET result = (
        SELECT json_object('id', q.id, 'subjectId', q.subject_id, 'title', q.title,
          'questionCount', json_array_length(q.questions), 'createdAt', q.created_at * 1000,
          'updatedAt', q.updated_at, 'isOwner', json('true'), 'canPractice', json('true'),
          'sharedCount', (SELECT count(*) FROM web_shares sh JOIN users ru ON ru.id = sh.recipient_id AND ru.active = 1
            WHERE sh.target_kind = 'exam' AND sh.target_id = q.id AND sh.owner_id = q.owner_id),
          'sharedAll', json(CASE WHEN EXISTS (SELECT 1 FROM web_shares sh WHERE sh.target_kind = 'exam'
            AND sh.target_id = q.id AND sh.owner_id = q.owner_id AND sh.recipient_key = '*') THEN 'true' ELSE 'false' END))
        FROM web_quizzes q WHERE q.id = web_exam_uploads.exam_id AND q.owner_id = web_exam_uploads.owner_id)
        WHERE id = ? AND owner_id = ? AND result IS NULL AND changes() = 1`)
      .bind(upload.id, user),
    db.prepare(`DELETE FROM web_quiz_drafts WHERE quiz_id = ? AND EXISTS
        (SELECT 1 FROM web_exam_uploads WHERE id = ? AND owner_id = ? AND result IS NOT NULL AND expected_revision IS NOT NULL)`)
      .bind(upload.exam_id, upload.id, user),
    db.prepare(`DELETE FROM web_exam_upload_chunks WHERE upload_id = ? AND EXISTS
        (SELECT 1 FROM web_exam_uploads WHERE id = ? AND owner_id = ? AND result IS NOT NULL)`)
      .bind(upload.id, upload.id, user),
  ]);
  const receipt = await db.prepare('SELECT result FROM web_exam_uploads WHERE id = ? AND owner_id = ?').bind(upload.id, user).first<string>('result');
  if (!receipt) return conflict();
  return Response.json(JSON.parse(receipt));
}
