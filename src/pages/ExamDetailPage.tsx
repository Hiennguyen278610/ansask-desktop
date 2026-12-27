import { media } from '@/platform/media';
import { useState } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import {
  ArrowLeft,
  Clock,
  Download,
  Eye,
  EyeOff,
  FilePenLine,
  MoreHorizontal,
  Pencil,
  Play,
  Share2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { ExamQuestionList } from '@/features/exam/components/ExamQuestionList';
import { RenameExamDialog } from '@/features/exam/components/RenameExamDialog';
import { useExamIO } from '@/features/exam/hooks/useExamIO';
import { ExamConfigDialog } from '@/features/exam-taking/components/ExamConfigDialog';
import { enterWebFullscreen } from '@/features/exam-taking/hooks/useFullscreen';
import { useSessionStore } from '@/features/exam-taking/store/session.store';
import { ShareDialog } from '@/features/share/components/ShareDialog';
import { HeaderActions } from '@/layouts/AppLayout/MainContent/HeaderSlot';
import { useExam, useExamQuestions, useExamReview } from '@/services/exam/queries';
import { useDeleteSessionDraft, useSessionDraft } from '@/services/session/queries';
import { EmptyState } from '@/shared/components/feedback/EmptyState';
import { GridSkeleton } from '@/shared/components/feedback/GridSkeleton';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { useIsMobile } from '@/shared/hooks/useMobile';

export function ExamDetailPage() {
  const isWeb = import.meta.env.MODE === 'web';
  const { subjectId, examId } = useParams({ from: '/_app/exams/$subjectId/$examId' });
  const navigate = useNavigate();
  const [showAnswers, setShowAnswers] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const isMobile = useIsMobile();

  const examQ = useExam(examId);
  const exam = examQ.data;
  const isOwner = !isWeb || (exam ? exam.isOwner !== false : false);
  const canPractice = !isWeb || (exam ? exam.canPractice !== false : false);
  const canReview = isOwner;

  const questionsQ = useExamQuestions(examId, canPractice);
  const reviewQ = useExamReview(examId, canReview && showAnswers && isWeb);
  const draftQ = useSessionDraft(examId, canPractice);
  const deleteDraft = useDeleteSessionDraft();
  const startSession = useSessionStore((s) => s.start);
  const { exportExam } = useExamIO(subjectId);

  const questions = canReview && showAnswers && reviewQ.data ? reviewQ.data : questionsQ.data ?? [];
  const draft = draftQ.data;

  const handleResumeDraft = () => {
    if (!draft || !exam || !canPractice) return;
    enterWebFullscreen();
    startSession(
      {
        examId: exam.id,
        subjectId,
        examTitle: exam.title,
        mode: draft.mode,
        questions: draft.questions,
        startedAt: draft.startedAt,
        elapsedSecBase: draft.elapsedSec,
      },
      { answers: draft.answers, firstTry: draft.firstTry, index: draft.currentIndex },
    );
    navigate({ to: '/take' });
  };

  const answeredInDraft = draft
    ? draft.questions.filter((q) => draft.answers[q.id] != null).length
    : 0;

  if (examQ.isError) {
    return (
      <EmptyState
        title="Không thể truy cập bộ đề này"
        description={
          examQ.error instanceof Error
            ? examQ.error.message
            : 'Bộ đề không tồn tại hoặc bạn không có quyền xem.'
        }
        action={
          <Button type="button" onClick={() => navigate({ to: '/exams' })}>
            <ArrowLeft className="h-4 w-4" />
            Về Đề bài
          </Button>
        }
      />
    );
  }

  return (
    <>
      <HeaderActions>
        {isMobile ? (
          <>
            {canReview && (
              <Button
                variant="outline"
                size="icon"
                aria-label={showAnswers ? 'Ẩn đáp án' : 'Hiện đáp án'}
                title={showAnswers ? 'Ẩn đáp án' : 'Hiện đáp án'}
                disabled={!exam || !canPractice}
                onClick={() => setShowAnswers((v) => !v)}
              >
                {showAnswers ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            )}
            {isWeb && isOwner && (
              <Button
                variant="outline"
                size="icon"
                aria-label="Chia sẻ bộ đề"
                title="Chia sẻ bộ đề"
                disabled={!exam}
                onClick={() => setShareOpen(true)}
              >
                <Share2 className="h-4 w-4" />
              </Button>
            )}
            {(isOwner || (isWeb && canReview)) && (
              <Button
                variant="outline"
                size="icon"
                aria-label="Thao tác khác"
                title="Thao tác khác"
                disabled={!exam}
                onClick={() => setMoreOpen(true)}
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            )}
            <Button
              className="ml-auto"
              disabled={!exam || exam.questionCount === 0 || !canPractice}
              onClick={() => setConfigOpen(true)}
            >
              <Play className="h-4 w-4" />
              Làm đề
            </Button>
          </>
        ) : (
          <>
            {isWeb && isOwner && (
              <Button
                variant="outline"
                aria-label="Chia sẻ bộ đề"
                title="Chia sẻ bộ đề"
                disabled={!exam}
                onClick={() => setShareOpen(true)}
              >
                <Share2 className="h-4 w-4" />
                <span>Chia sẻ</span>
              </Button>
            )}
            {isOwner && (
              <Button
                variant="outline"
                aria-label="Đổi tên bộ đề"
                title="Đổi tên bộ đề"
                disabled={!exam}
                onClick={() => setRenameOpen(true)}
              >
                <Pencil className="h-4 w-4" />
                <span>Đổi tên</span>
              </Button>
            )}
            {canReview && (
              <Button
                variant="outline"
                aria-label={showAnswers ? 'Ẩn đáp án' : 'Hiện đáp án'}
                title={showAnswers ? 'Ẩn đáp án' : 'Hiện đáp án'}
                disabled={!exam || !canPractice}
                onClick={() => setShowAnswers((v) => !v)}
              >
                {showAnswers ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                <span>{showAnswers ? 'Ẩn đáp án' : 'Hiện đáp án'}</span>
              </Button>
            )}
            {canReview && (
              <>
                <Button
                  variant="outline"
                  aria-label="Xuất TXT"
                  disabled={!exam || !canPractice}
                  onClick={() => exam && exportExam(exam.id, exam.title, 'txt')}
                >
                  <Download className="h-4 w-4" />
                  Xuất TXT
                </Button>
                <Button
                  variant="outline"
                  aria-label="Xuất JSON"
                  disabled={!exam || !canPractice}
                  onClick={() => exam && exportExam(exam.id, exam.title, 'json')}
                >
                  <Download className="h-4 w-4" />
                  Xuất JSON
                </Button>
              </>
            )}
            {isOwner && (
              <Button
                variant="outline"
                aria-label="Sửa đề"
                disabled={!exam || !canPractice}
                onClick={() =>
                  navigate({ to: '/exams/$subjectId/$examId/edit', params: { subjectId, examId } })
                }
              >
                <FilePenLine className="h-4 w-4" />
                Sửa đề
              </Button>
            )}
            <Button
              disabled={!exam || exam.questionCount === 0 || !canPractice}
              onClick={() => setConfigOpen(true)}
            >
              <Play className="h-4 w-4" />
              Làm đề
            </Button>
          </>
        )}
      </HeaderActions>

      {isWeb && exam && !isOwner && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] bg-[var(--primary-soft)] px-4 py-2.5 text-sm text-[var(--primary-text)]">
          <span className="font-medium">
            Bộ đề được chia sẻ bởi @{exam.ownerUsername ?? 'người dùng'} • Chỉ làm đề
            {!canPractice
              ? ' • Không còn khả dụng'
              : exam.allowAnswersAfterSubmit
                ? ' • Xem đáp án sau khi nộp bài'
                : ' • Ẩn đáp án gốc sau khi nộp bài'}
          </span>
        </div>
      )}

      {draft && exam && canPractice && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-lg)] bg-[var(--surface)] p-4 shadow-[var(--shadow-elevated)]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--primary-soft)] text-[var(--primary-text)]">
              <Clock className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--text)]">
                Bạn có phiên làm dở ({draft.mode === 'quiz' ? 'Trắc nghiệm' : 'Flash card'})
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Đã chọn {answeredInDraft}/{draft.questions.length} câu • Cập nhật lúc{' '}
                {new Date(draft.updatedAt).toLocaleString('vi-VN')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={deleteDraft.isPending}
              onClick={() =>
                deleteDraft.mutate(examId, {
                  onSuccess: () => toast.success('Đã xóa bản nháp'),
                })
              }
            >
              <Trash2 className="h-4 w-4" />
              Hủy bản nháp
            </Button>
            <Button type="button" size="sm" onClick={handleResumeDraft}>
              <Play className="h-4 w-4" />
              Tiếp tục làm bài
            </Button>
          </div>
        </div>
      )}

      {isWeb && exam && !canPractice ? (
        <EmptyState
          title="Bộ đề không còn khả dụng để luyện tập"
          description="Chủ bộ đề đã tắt chia sẻ hoặc xóa bộ đề này. Bạn vẫn có thể xem các bài đã nộp trong Lịch sử làm bài."
          action={
            <Button type="button" onClick={() => navigate({ to: '/exams' })}>
              <ArrowLeft className="h-4 w-4" />
              Về Đề bài
            </Button>
          }
        />
      ) : examQ.isLoading || questionsQ.isLoading ? (
        <GridSkeleton columns={1} count={4} />
      ) : (
        <ExamQuestionList questions={questions} showAnswers={canReview && showAnswers} />
      )}

      {exam && (
        <>
          <ExamConfigDialog
            open={configOpen}
            onOpenChange={setConfigOpen}
            examId={exam.id}
            subjectId={subjectId}
            examTitle={exam.title}
            total={exam.questionCount}
          />
          {isOwner && (
            <RenameExamDialog exam={renameOpen ? exam : null} onOpenChange={setRenameOpen} />
          )}
          {isWeb && isOwner && (
            <ShareDialog
              open={shareOpen}
              onOpenChange={setShareOpen}
              kind="exam"
              targetId={exam.id}
              targetName={exam.title}
            />
          )}
          <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
            <DialogContent className="max-w-xs">
              <DialogHeader>
                <DialogTitle>Thao tác bộ đề</DialogTitle>
              </DialogHeader>
              <div className="mt-3 grid gap-2">
                {(isWeb || !!media) && isOwner && canPractice && (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 justify-start gap-2.5"
                    onClick={() => {
                      setMoreOpen(false);
                      navigate({ to: '/exams/$subjectId/$examId/edit', params: { subjectId, examId } });
                    }}
                  >
                    <FilePenLine className="h-4 w-4" />
                    Sửa nội dung bộ đề
                  </Button>
                )}
                {isOwner && (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 justify-start gap-2.5"
                    onClick={() => {
                      setMoreOpen(false);
                      setRenameOpen(true);
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                    Đổi tên bộ đề
                  </Button>
                )}
                {(isWeb || !!media) && canReview && canPractice && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 justify-start gap-2.5"
                      onClick={() => {
                        setMoreOpen(false);
                        void exportExam(exam.id, exam.title, 'txt');
                      }}
                    >
                      <Download className="h-4 w-4" />
                      Xuất file TXT
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 justify-start gap-2.5"
                      onClick={() => {
                        setMoreOpen(false);
                        void exportExam(exam.id, exam.title, 'json');
                      }}
                    >
                      <Download className="h-4 w-4" />
                      Xuất file JSON
                    </Button>
                  </>
                )}
              </div>
            </DialogContent>
          </Dialog>
        </>
      )}
    </>
  );
}
