import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ChevronRight, Globe, Pencil, Share2, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import type { Subject } from '@/domain/types';
import { ConfirmDialog } from '@/shared/components/feedback/ConfirmDialog';
import { SubjectIcon } from '@/shared/components/SubjectIcon';
import { getSubjectIconUrl } from '@/shared/lib/subject-icons';
import { cn } from '@/shared/lib/cn';
import { RenameSubjectDialog } from './RenameSubjectDialog';

interface SubjectCardProps {
  subject: Subject;
  canRename?: boolean;
  onShare?: () => void;
  onDelete?: () => Promise<unknown> | void;
}

export function SubjectCard({ subject, onDelete, onShare, canRename = true }: SubjectCardProps) {
  const navigate = useNavigate();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<Subject | null>(null);
  const iconUrl = getSubjectIconUrl(subject.icon);

  const actionCount = Number(Boolean(onShare)) + Number(canRename) + Number(Boolean(onDelete));
  const titlePadding = actionCount >= 3 ? 'pr-24' : actionCount > 0 ? 'pr-16' : 'pr-0';
  const isSharedRecipient = subject.isOwner === false;
  const isOwnerSharing =
    !isSharedRecipient && (Boolean(subject.sharedAll) || (subject.sharedCount ?? 0) > 0);

  return (
    <>
      <div className="group relative h-36 rounded-[var(--radius-lg)] bg-[var(--surface)] transition-all hover:outline-2 hover:outline-[var(--primary)]">
        <button
          type="button"
          onClick={() => navigate({ to: '/exams/$subjectId', params: { subjectId: subject.id } })}
          className="flex h-full w-full flex-col justify-between rounded-[var(--radius-lg)] p-4 text-left focus-visible:outline-2 focus-visible:outline-[var(--primary)] cursor-pointer"
        >
          <div className={cn('flex min-w-0 items-center gap-3', titlePadding)}>
            {iconUrl && <SubjectIcon url={iconUrl} className="h-10 w-10 shrink-0" />}
            <div className="min-w-0">
              <h3 className="truncate text-base font-semibold text-[var(--text)]">{subject.name}</h3>
              {isSharedRecipient && subject.ownerUsername && (
                <p className="truncate text-xs text-[var(--text-muted)]">Từ @{subject.ownerUsername}</p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--text-muted)]">
            <span>
              {subject.examCount} bộ đề • {subject.questionCount} câu hỏi
            </span>
            {isOwnerSharing && (
              <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--primary-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--primary-text)]">
                {subject.sharedAll ? (
                  <>
                    <Globe className="h-3 w-3" />
                    Mọi người
                  </>
                ) : (
                  <>
                    <Users className="h-3 w-3" />
                    {subject.sharedCount} người
                  </>
                )}
              </span>
            )}
            {isSharedRecipient && subject.allowAnswersAfterSubmit && (
              <span className="inline-flex items-center rounded-[var(--radius-sm)] bg-[var(--success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--success-text)]">
                Xem đáp án sau nộp
              </span>
            )}
          </div>
          <div className="flex w-full items-center justify-between text-xs font-semibold text-[var(--primary-text)]">
            <span>Mở bộ đề</span>
            <ChevronRight className="h-4 w-4" />
          </div>
        </button>
        {actionCount > 0 && (
          <div className="absolute right-3 top-3 flex items-center gap-1">
            {onShare && (
              <button
                type="button"
                title="Chia sẻ môn học"
                aria-label="Chia sẻ môn học"
                onClick={onShare}
                className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-subtle)] transition-colors hover:bg-[var(--primary-soft)] hover:text-[var(--primary-text)] focus-visible:outline-2 focus-visible:outline-[var(--primary)] cursor-pointer"
              >
                <Share2 className="h-4 w-4" />
              </button>
            )}
            {canRename && (
              <button
                type="button"
                title="Đổi tên môn học"
                aria-label="Đổi tên môn học"
                onClick={() => setRenameTarget(subject)}
                className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-subtle)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--primary)] cursor-pointer"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                title="Xóa môn học"
                aria-label="Xóa môn học"
                onClick={() => setConfirmOpen(true)}
                className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-subtle)] transition-colors hover:bg-[var(--destroy-soft)] hover:text-[var(--destroy-text)] focus-visible:outline-2 focus-visible:outline-[var(--primary)] cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>

      <RenameSubjectDialog
        subject={renameTarget}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
      />

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Xóa môn học?"
        description={`Môn "${subject.name}" sẽ được chuyển vào thùng rác.`}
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
