import type {
  AnswerRecord,
  AttemptCursor,
  AttemptDetail,
  AttemptListItem,
  AttemptMode,
  Id,
  Question,
} from '@/domain/types';
import { call } from '@/shared/api/client';
import type { Page, PageParams } from '@/shared/api/types';

export interface AttemptSaveInput {
  examId: Id;
  mode: AttemptMode;
  questions: Question[];
  answers: Record<Id, AnswerRecord>;
  total: number;
  correct: number;
  score: number;
  elapsedSec: number;
  startedAt: number;
}

export const attemptService = {
  list: (p: { subjectId?: Id; examId?: Id } & PageParams<AttemptCursor>, signal?: AbortSignal) =>
    call<Page<AttemptListItem, AttemptCursor>>('attempt_list', { req: p }, { signal }),
  save: (input: AttemptSaveInput) => call<{ id: Id }>('attempt_save', { req: import.meta.env.MODE === 'web'
    ? { ...input, questions: input.questions.map((q) => ({ id: q.id, options: q.options.map((o) => ({ id: o.id })) })) }
    : input }),
  get: (id: Id, signal?: AbortSignal) => call<AttemptDetail>('attempt_get', { req: { id } }, { signal }),
};
