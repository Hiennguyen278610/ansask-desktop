import type { ExamInput, ExamSummary, Id, TimeCursor } from '@/domain/types';
import { call } from '@/shared/api/client';
import type { Page, PageParams } from '@/shared/api/types';
import { uploadExam, type UploadProgress } from './upload';

export const examService = {
  list: (p: { subjectId: Id; query?: string } & PageParams<TimeCursor>, signal?: AbortSignal) =>
    call<Page<ExamSummary, TimeCursor>>('exam_list', { req: p }, { signal }),
  get: (id: Id, signal?: AbortSignal) => call<ExamSummary>('exam_get', { req: { id } }, { signal }),
  create: (subjectId: Id, input: ExamInput, onProgress?: (progress: UploadProgress) => void) =>
    import.meta.env.MODE === 'web' ? uploadExam({ subjectId }, input, onProgress)
      : call<ExamSummary>('exam_create', { req: { subjectId, input } }),
  update: (id: Id, input: ExamInput, onProgress?: (progress: UploadProgress) => void) =>
    import.meta.env.MODE === 'web' ? uploadExam({ id }, input, onProgress)
      : call<ExamSummary>('exam_update', { req: { id, input } }),
  rename: (id: Id, title: string) =>
    call<ExamSummary>('exam_rename', { req: { id, title } }),
  softDelete: (id: Id) => call<void>('exam_soft_delete', { req: { id } }),
};
