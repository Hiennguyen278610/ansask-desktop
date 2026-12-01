import type { ExamInput, ExamSummary } from '@/domain/types';
import { MAX_EXAM_BYTES, MAX_EXAM_QUESTIONS, MAX_QUESTION_BATCH_BYTES, QUESTION_BATCH_SIZE } from '@/domain/exam-limits';
import { AppError, call } from '@/shared/api/client';

export type UploadProgress = { received: number; total: number };

async function uploadCall<T>(command: string, req: Record<string, unknown>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call<T>(command, { req });
    } catch (error) {
      const retryable = error instanceof TypeError || (error instanceof AppError && Number(error.code) >= 500);
      if (!retryable || attempt >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 300 * 2 ** attempt));
    }
  }
}

export async function uploadExam(
  target: { id: string } | { subjectId: string },
  input: ExamInput,
  onProgress?: (progress: UploadProgress) => void,
): Promise<ExamSummary> {
  if (!input.title.trim() || input.title.trim().length > 180) throw new AppError('VALIDATION', 'Tên bộ đề cần từ 1 đến 180 ký tự.');
  if (!input.questions.length || input.questions.length > MAX_EXAM_QUESTIONS) {
    throw new AppError('VALIDATION', `Bộ đề phải có từ 1 đến ${MAX_EXAM_QUESTIONS} câu hỏi.`);
  }
  // Validate byte budgets before starting an upload. Unicode content is measured in UTF-8.
  const encoder = new TextEncoder();
  const sizes = input.questions.map((q) => encoder.encode(JSON.stringify(q)).byteLength + 1);
  if (sizes.reduce((sum, size) => sum + size, 2) > MAX_EXAM_BYTES) {
    throw new AppError('VALIDATION', 'Nội dung bộ đề quá lớn (tối đa 1,4 MB).');
  }
  const uploadId = crypto.randomUUID();
  try {
    const started = await uploadCall<UploadProgress>('exam_upload_begin', {
      uploadId, ...target, title: input.title, total: input.questions.length,
    });
    onProgress?.(started);
    let offset = started.received;
    while (offset < input.questions.length) {
      let end = offset;
      let bytes = 2;
      while (end < input.questions.length && end - offset < QUESTION_BATCH_SIZE
        && bytes + sizes[end] <= MAX_QUESTION_BATCH_BYTES) {
        bytes += sizes[end++];
      }
      if (end === offset) throw new AppError('VALIDATION', `Câu ${offset + 1} quá lớn để gửi.`);
      // Each request is awaited: the next batch starts only after the previous one is stored.
      const saved = await uploadCall<UploadProgress>('exam_upload_chunk', {
        uploadId, offset, questions: input.questions.slice(offset, end),
      });
      if (saved.received !== end) throw new AppError('409', 'Thứ tự gửi câu hỏi đã thay đổi. Hãy lưu lại.');
      offset = saved.received;
      onProgress?.(saved);
    }
    return await uploadCall<ExamSummary>('exam_upload_commit', { uploadId });
  } catch (error) {
    // A failed commit response may follow a successful write; cancel never deletes a receipt/live exam.
    await call('exam_upload_cancel', { req: { uploadId } }).catch(() => undefined);
    throw error;
  }
}
