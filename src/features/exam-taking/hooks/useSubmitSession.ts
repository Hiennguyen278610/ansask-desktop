import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { evaluate } from '@/domain/scoring';
import { useSaveAttempt } from '@/services/attempt/queries';
import { sessionService } from '@/services/session/service';
import { getSessionElapsedSec, useSessionStore } from '../store/session.store';

export function useSubmitSession() {
  const navigate = useNavigate();
  const saveAttempt = useSaveAttempt();
  const [checking, setChecking] = useState(false);

  const submit = async (options?: { onBeforeNavigate?: () => void }) => {
    let s = useSessionStore.getState();
    if (!s.session) return;

    if (import.meta.env.MODE === 'web' && s.session.mode === 'flashcard') {
      const currentQuestion = s.session.questions[s.index];
      const selectedId = currentQuestion ? (s.answers[currentQuestion.id] ?? null) : null;
      if (currentQuestion && selectedId != null && s.firstTry[currentQuestion.id] === undefined) {
        setChecking(true);
        try {
          const { correct } = await sessionService.checkFlashcard({
            examId: s.session.examId,
            startedAt: s.session.startedAt,
            questionId: currentQuestion.id,
            optionId: selectedId,
          });
          const latest = useSessionStore.getState();
          if (latest.session?.startedAt !== s.session.startedAt) return;
          latest.confirm(correct);
          s = useSessionStore.getState();
        } catch (error) {
          toast.error(error instanceof Error ? error.message : 'Không thể kiểm tra đáp án');
          return;
        } finally {
          setChecking(false);
        }
      }
    }

    if (!s.session) return;

    const result = evaluate(s.session.questions, s.answers, s.firstTry, s.session.mode);
    let id: string;
    try {
      ({ id } = await saveAttempt.mutateAsync({
        examId: s.session.examId,
        mode: s.session.mode,
        questions: s.session.questions,
        answers: result.answers,
        total: result.total,
        correct: result.correct,
        score: result.score,
        elapsedSec: getSessionElapsedSec(s.session),
        startedAt: s.session.startedAt,
      }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể nộp bài');
      return;
    }

    const { subjectId, examId } = s.session;
    options?.onBeforeNavigate?.();
    s.reset();
    await navigate({
      to: '/exams/$subjectId/$examId/result/$attemptId',
      params: { subjectId, examId, attemptId: id },
    });
  };

  return { submit, isSubmitting: checking || saveAttempt.isPending };
}
