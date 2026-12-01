import type { AttemptMode, Id, Question, SessionDraft } from '@/domain/types';
import { call } from '@/shared/api/client';

export interface SessionSaveInput {
  examId: Id;
  mode: AttemptMode;
  questions: Question[];
  answers: Record<Id, Id | null>;
  firstTry: Record<Id, boolean>;
  currentIndex: number;
  startedAt: number;
  elapsedSec: number;
}

export const sessionService = {
  checkFlashcard: (req: { examId: Id; startedAt: number; questionId: Id; optionId: Id }) =>
    call<{ correct: boolean }>('flashcard_check', { req }),
  save: (input: SessionSaveInput) => call<{ id: Id }>('session_save', { req: import.meta.env.MODE === 'web'
    ? { ...input, questions: input.questions.map((q) => ({ id: q.id, options: q.options.map((o) => ({ id: o.id })) })) }
    : input }),
  get: (examId: Id, signal?: AbortSignal) =>
    call<SessionDraft | null>('session_get', { req: { examId } }, { signal }),
  delete: (examId: Id) => call<void>('session_delete', { req: { examId } }),
};
