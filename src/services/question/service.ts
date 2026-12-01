import type { Id, Question } from '@/domain/types';
import { call } from '@/shared/api/client';
import { QUESTION_BATCH_SIZE } from '@/domain/exam-limits';

async function loadPages(examId: Id, review: boolean): Promise<Question[]> {
  const items: Question[] = [];
  let offset: number | null = 0;
  let revision: number | undefined;
  while (offset !== null) {
    const page: { items: Question[]; nextOffset: number | null; revision: number } = await call('question_list_page', {
      req: { examId, review, offset, limit: QUESTION_BATCH_SIZE, revision },
    });
    items.push(...page.items);
    offset = page.nextOffset;
    revision = page.revision;
  }
  return items;
}

export const questionService = {
  listAll: (examId: Id) => import.meta.env.MODE === 'web' ? loadPages(examId, false)
    : call<Question[]>('question_list_all', { req: { examId } }),
  review: (examId: Id) => import.meta.env.MODE === 'web' ? loadPages(examId, true)
    : call<Question[]>('question_list_all', { req: { examId } }),
};
