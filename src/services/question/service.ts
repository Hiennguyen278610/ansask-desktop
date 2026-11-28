import type { Id, Question } from '@/domain/types';
import { call } from '@/shared/api/client';

export const questionService = {
  listAll: (examId: Id) => call<Question[]>('question_list_all', { req: { examId } }),
  review: (examId: Id) => call<Question[]>(import.meta.env.MODE === 'web' ? 'question_list_review' : 'question_list_all', { req: { examId } }),
};
