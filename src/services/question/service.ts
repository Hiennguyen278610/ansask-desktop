import type { Id, Question } from '@/domain/types';
import { AppError, call, isRetryableError } from '@/shared/api/client';
import { QUESTION_BATCH_SIZE } from '@/domain/exam-limits';

type QuestionPage = { items: Question[]; nextOffset: number | null; revision: number };

function abortError(): DOMException {
  return new DOMException('The operation was aborted.', 'AbortError');
}

function waitWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      globalThis.clearTimeout(timer);
      reject(abortError());
    };
    const timer = globalThis.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchPageWithRetry(
  req: { examId: Id; review: boolean; offset: number; limit: number; revision?: number },
  signal?: AbortSignal,
): Promise<QuestionPage> {
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw abortError();
    try {
      return await call<QuestionPage>('question_list_page', { req }, { signal });
    } catch (error) {
      if (!isRetryableError(error) || attempt >= 2) throw error;
      await waitWithSignal(300 * 2 ** attempt, signal);
    }
  }
}

export async function loadQuestionPages(
  examId: Id,
  review: boolean,
  signal?: AbortSignal,
): Promise<Question[]> {
  let retriedRevision = false;
  for (;;) {
    const items: Question[] = [];
    let offset: number | null = 0;
    let revision: number | undefined;
    try {
      while (offset !== null) {
        const page = await fetchPageWithRetry(
          { examId, review, offset, limit: QUESTION_BATCH_SIZE, revision },
          signal,
        );
        items.push(...page.items);
        offset = page.nextOffset;
        revision = page.revision;
      }
      return items;
    } catch (error) {
      if (!retriedRevision && revision !== undefined && error instanceof AppError && error.code === '409') {
        retriedRevision = true;
        continue;
      }
      throw error;
    }
  }
}

export const questionService = {
  listAll: (examId: Id, signal?: AbortSignal) =>
    import.meta.env.MODE === 'web'
      ? loadQuestionPages(examId, false, signal)
      : call<Question[]>('question_list_all', { req: { examId } }, { signal }),
  review: (examId: Id, signal?: AbortSignal) =>
    import.meta.env.MODE === 'web'
      ? loadQuestionPages(examId, true, signal)
      : call<Question[]>('question_list_all', { req: { examId } }, { signal }),
};
