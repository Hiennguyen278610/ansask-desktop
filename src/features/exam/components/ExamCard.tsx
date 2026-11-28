import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ChevronRight, Globe, Pencil, Share2, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import type { ExamSummary } from '@/domain/types';
import { ConfirmDialog } from '@/shared/components/feedback/ConfirmDialog';
import { cn } from '@/shared/lib/cn';
import { RenameExamDialog } from './RenameExamDialog';

interface ExamCardProps {
  exam: ExamSummary;
  canRename?: boolean;
  onShare?: () => void;
  onDelete?: () => Promise<unknown> | void;
}

export function ExamCard({ exam, onDelete, onShare, canRename = true }: ExamCardProps) {
  const navigate = useNavigate();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ExamSummary | null>(null);

  const openDetail = () =>
    navigate({
      to: '/exams/$subjectId/$examId',
      params: { subjectId: exam.subjectId, examId: exam.id },
    });

  const actionCount = Number(Boolean(onShare)) + Number(canRename) + Number(Boolean(onDelete));
  const titlePadding = actionCount >= 3 ? 'pr-24' : actionCount > 0 ? 'pr-16' : 'pr-0';
  const isSharedRecipient = exam.isOwner === false;
  const isOwnerSharing =
    !isSharedRecipient && (Boolean(exam.sharedAll) || (exam.sharedCount ?? 0) > 0);

  return (
    <>
      <div className="relative h-36 rounded-[var(--radius-lg)] bg-[var(--surface)] transition-all hover:outline-2 hover:outline-[var(--primary)]">
        <button
          type="button"
          onClick={openDetail}
          className="flex h-full w-full flex-col justify-between rounded-[var(--radius-lg)] p-4 text-left focus-visible:outline-2 focus-visible:outline-[var(--primary)] cursor-pointer"
        >
          <h3 className={cn('line-clamp-2 text-base font-semibold text-[var(--text)]', titlePadding)}>
            {exam.title}
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--text-muted)]">
            <span>{exam.questionCount} câu hỏi</span>
            {isOwnerSharing && (
              <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--primary-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--primary-text)]">
                {exam.sharedAll ? (
                  <>
                    <Globe className="h-3 w-3" />
                    Mọi người
                  </>
                ) : (
                  <>
                    <Users className="h-3 w-3" />
                    {exam.sharedCount} người
                  </>
                )}
              </span>
            )}
            {isSharedRecipient && exam.ownerUsername && (
              <span className="text-xs text-[var(--text-subtle)]">Từ @{exam.ownerUsername}</span>
            )}
            {isSharedRecipient && exam.allowAnswersAfterSubmit && (
              <span className="inline-flex items-center rounded-[var(--radius-sm)] bg-[var(--success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--success-text)]">
                Xem đáp án sau nộp
              </span>
            )}
          </div>
          <div className="flex w-full items-center justify-between text-xs font-semibold text-[var(--primary-text)]">
            <span>Xem chi tiết đề</span>
            <ChevronRight className="h-4 w-4" />
          </div>
        </button>
        {actionCount > 0 && (
          <div className="absolute right-3 top-3 flex items-center gap-1">
            {onShare && (
              <button
                type="button"
                title="Chia sẻ bộ đề"
                aria-label="Chia sẻ bộ đề"
                onClick={onShare}
                className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-subtle)] transition-colors hover:bg-[var(--primary-soft)] hover:text-[var(--primary-text)] focus-visible:outline-2 focus-visible:outline-[var(--primary)] cursor-pointer"
              >
                <Share2 className="h-4 w-4" />
              </button>
            )}
            {canRename && (
              <button
                type="button"
                title="Đổi tên bộ đề"
                aria-label="Đổi tên bộ đề"
                onClick={() => setRenameTarget(exam)}
                className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-subtle)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--primary)] cursor-pointer"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                title="Xóa bộ đề"
                aria-label="Xóa bộ đề"
                onClick={() => setConfirmOpen(true)}
                className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-subtle)] transition-colors hover:bg-[var(--destroy-soft)] hover:text-[var(--destroy-text)] focus-visible:outline-2 focus-visible:outline-[var(--primary)] cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>

      <RenameExamDialog
        exam={renameTarget}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
      />

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Xóa bộ đề?"
        description={`Bộ đề "${exam.title}" sẽ được chuyển vào thùng rác.`}
        confirmLabel="Xóa"
        destructive
        onConfirm={async () => {
          await onDelete?.();
          toast.success('Đã chuyển vào thùng rác');
          setConfirmOpen(false);
        }}
      />
    </>
  );
}
