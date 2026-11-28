import { useEffect, useRef } from 'react';
import { useBlocker, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { FlashcardView } from '@/features/exam-taking/components/FlashcardView';
import { QuizView, type QuizViewHandle } from '@/features/exam-taking/components/QuizView';
import { TakingHeader } from '@/features/exam-taking/components/TakingHeader';
import { useFullscreen } from '@/features/exam-taking/hooks/useFullscreen';
import { useSubmitSession } from '@/features/exam-taking/hooks/useSubmitSession';
import {
  getSessionElapsedSec,
  useSessionStore,
} from '@/features/exam-taking/store/session.store';
import { useSaveSessionDraft } from '@/services/session/queries';
import { ConfirmDialog } from '@/shared/components/feedback/ConfirmDialog';

function buildSessionSignature(state: {
  session: { examId: string; startedAt: number } | null;
  answers: Record<string, string | null>;
  firstTry: Record<string, boolean>;
  index: number;
}): string {
  if (!state.session) return '';
  return JSON.stringify({
    examId: state.session.examId,
    startedAt: state.session.startedAt,
    index: state.index,
    answers: state.answers,
    firstTry: state.firstTry,
  });
}

export function ExamTakingPage() {
  const { isFullscreen, isSupported: canToggleFullscreen, toggleFullscreen } = useFullscreen();
  const navigate = useNavigate();
  const session = useSessionStore((s) => s.session);
  const { submit, isSubmitting } = useSubmitSession();
  const saveDraft = useSaveSessionDraft();
  const saveDraftInBackground = saveDraft.mutate;
  const quizRef = useRef<QuizViewHandle>(null);
  const bypassBlockRef = useRef(false);
  const inFlightBackgroundRef = useRef(false);
  const isSubmittingRef = useRef(isSubmitting);
  isSubmittingRef.current = isSubmitting;

  const sessionKey = session ? `${session.examId}:${session.startedAt}` : '';
  const lastSavedSignatureRef = useRef<string>(buildSessionSignature(useSessionStore.getState()));

  useEffect(() => {
    bypassBlockRef.current = false;
    lastSavedSignatureRef.current = buildSessionSignature(useSessionStore.getState());
  }, [sessionKey]);

  const hasActiveSession = session !== null;
  const blocker = useBlocker({
    shouldBlockFn: () => hasActiveSession && !bypassBlockRef.current,
    withResolver: true,
    enableBeforeUnload: () => hasActiveSession && !bypassBlockRef.current,
  });

  // Periodic background draft save every 15s only when user state actually changed
  useEffect(() => {
    const id = window.setInterval(() => {
      if (inFlightBackgroundRef.current || isSubmittingRef.current || bypassBlockRef.current) return;
      const state = useSessionStore.getState();
      if (!state.session) return;
      const signature = buildSessionSignature(state);
      if (signature === lastSavedSignatureRef.current) return;
      inFlightBackgroundRef.current = true;
      saveDraftInBackground(
        {
          examId: state.session.examId,
          mode: state.session.mode,
          questions: state.session.questions,
          answers: state.answers,
          firstTry: state.firstTry,
          currentIndex: state.index,
          startedAt: state.session.startedAt,
          elapsedSec: getSessionElapsedSec(state.session),
        },
        {
          onSuccess: () => {
            lastSavedSignatureRef.current = signature;
          },
          onSettled: () => {
            inFlightBackgroundRef.current = false;
          },
        },
      );
    }, 15_000);
    return () => window.clearInterval(id);
  }, [saveDraftInBackground]);

  if (!session) return null;

  const handleSubmit = () => {
    void submit({
      onBeforeNavigate: () => {
        bypassBlockRef.current = true;
      },
    });
  };

  const handleSaveAndExit = async () => {
    const state = useSessionStore.getState();
    if (!state.session) return;
    const { subjectId, examId } = state.session;
    const signature = buildSessionSignature(state);
    try {
      await saveDraft.mutateAsync({
        examId,
        mode: state.session.mode,
        questions: state.session.questions,
        answers: state.answers,
        firstTry: state.firstTry,
        currentIndex: state.index,
        startedAt: state.session.startedAt,
        elapsedSec: getSessionElapsedSec(state.session),
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể lưu phiên làm dở');
      return;
    }
    lastSavedSignatureRef.current = signature;
    bypassBlockRef.current = true;
    state.reset();
    toast.success('Đã lưu phiên làm dở');
    await navigate({ to: '/exams/$subjectId/$examId', params: { subjectId, examId } });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <TakingHeader
        onSubmit={handleSubmit}
        onSaveAndExit={handleSaveAndExit}
        isSubmitting={isSubmitting}
        isSavingDraft={saveDraft.isPending}
        onJumpToQuestion={(i) => quizRef.current?.scrollToIndex(i)}
        isFullscreen={isFullscreen}
        canToggleFullscreen={canToggleFullscreen}
        onToggleFullscreen={toggleFullscreen}
      />
      {session.mode === 'quiz' ? (
        <QuizView ref={quizRef} />
      ) : (
        <FlashcardView onFinish={handleSubmit} />
      )}

      <ConfirmDialog
        open={blocker.status === 'blocked'}
        onOpenChange={(open) => {
          if (!open && blocker.status === 'blocked') {
            blocker.reset();
          }
        }}
        title="Rời khỏi bài làm?"
        description="Bạn đang trong phiên làm bài. Nếu rời đi mà chưa lưu, tiến độ gần nhất có thể bị mất."
        confirmLabel="Rời khỏi"
        cancelLabel="Tiếp tục làm"
        destructive
        onConfirm={() => {
          if (blocker.status === 'blocked') {
            bypassBlockRef.current = true;
            useSessionStore.getState().reset();
            blocker.proceed();
          }
        }}
      />
    </div>
  );
}
