import { useMemo, useState, type SubmitEvent } from 'react';
import { Globe, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import type { Id, ShareConfig, ShareKind, ShareRecipient } from '@/domain/types';
import { useShareConfig, useShareRecipients, useUpdateShare } from '@/services/share/queries';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Switch } from '@/shared/components/ui/switch';

interface ShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: ShareKind;
  targetId: Id;
  targetName: string;
}

interface ShareDialogFormProps {
  kind: ShareKind;
  targetId: Id;
  initialConfig: ShareConfig;
  recipients: ShareRecipient[];
  onClose: () => void;
}

function ShareDialogForm({
  kind,
  targetId,
  initialConfig,
  recipients,
  onClose,
}: ShareDialogFormProps) {
  const [shareAll, setShareAll] = useState(initialConfig.shareAll);
  const [allowAnswers, setAllowAnswers] = useState(initialConfig.allowAnswers);
  const [recipientIds, setRecipientIds] = useState<Id[]>(initialConfig.recipientIds);
  const [filter, setFilter] = useState('');
  const updateShare = useUpdateShare(kind, targetId);

  const selectedSet = useMemo(() => new Set(recipientIds), [recipientIds]);
  const filteredRecipients = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return recipients;
    return recipients.filter((r) => r.username.toLowerCase().includes(q));
  }, [recipients, filter]);

  const isSharing = shareAll || recipientIds.length > 0;
  const currentlyShared = initialConfig.shareAll || initialConfig.recipientIds.length > 0;

  const toggleRecipient = (id: Id, checked: boolean) => {
    setRecipientIds((prev) => {
      if (checked) return prev.includes(id) ? prev : [...prev, id];
      return prev.filter((item) => item !== id);
    });
  };

  const handleSave = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      await updateShare.mutateAsync({
        shareAll,
        allowAnswers: isSharing && allowAnswers,
        recipientIds: shareAll ? [] : recipientIds,
      });
      toast.success(isSharing ? 'Đã lưu cài đặt chia sẻ' : 'Đã tắt chia sẻ');
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể lưu cài đặt chia sẻ.');
    }
  };

  const handleTurnOff = async () => {
    try {
      await updateShare.mutateAsync({
        shareAll: false,
        allowAnswers: false,
        recipientIds: [],
      });
      toast.success('Đã tắt chia sẻ');
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể tắt chia sẻ.');
    }
  };

  return (
    <form onSubmit={(e) => { void handleSave(e); }} className="mt-4 space-y-5">
      <div className="flex items-start justify-between gap-4 rounded-[var(--radius-md)] bg-[var(--surface-muted)] p-3.5">
        <div className="min-w-0 space-y-0.5">
          <label htmlFor="share-all-switch" className="flex items-center gap-2 text-sm font-semibold text-[var(--text)] cursor-pointer">
            <Globe className="h-4 w-4 text-[var(--primary-text)]" />
            Chia sẻ cho tất cả tài khoản
          </label>
          <p className="text-xs text-[var(--text-muted)]">
            Mọi tài khoản đang hoạt động trong hệ thống đều có thể làm {kind === 'subject' ? 'các bộ đề trong môn này' : 'bộ đề này'}.
          </p>
        </div>
        <Switch
          id="share-all-switch"
          checked={shareAll}
          disabled={updateShare.isPending}
          onCheckedChange={setShareAll}
        />
      </div>

      {!shareAll && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-sm font-medium text-[var(--text)]">
              <Users className="h-4 w-4 text-[var(--text-muted)]" />
              Chọn tài khoản nhận chia sẻ
            </span>
            <span className="text-xs text-[var(--text-muted)]">
              Đã chọn {recipientIds.length}
            </span>
          </div>

          {recipients.length > 6 && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-subtle)]" />
              <Input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Tìm theo username..."
                className="h-8 pl-8 text-xs"
              />
            </div>
          )}

          {recipients.length === 0 ? (
            <div className="rounded-[var(--radius-md)] border border-dashed p-4 text-center text-xs text-[var(--text-muted)]">
              Chưa có tài khoản khác đang hoạt động trong hệ thống.
            </div>
          ) : filteredRecipients.length === 0 ? (
            <div className="rounded-[var(--radius-md)] border border-dashed p-4 text-center text-xs text-[var(--text-muted)]">
              Không tìm thấy tài khoản phù hợp.
            </div>
          ) : (
            <div className="max-h-52 space-y-1 overflow-y-auto rounded-[var(--radius-md)] border p-2">
              {filteredRecipients.map((recipient) => {
                const checked = selectedSet.has(recipient.id);
                return (
                  <label
                    key={recipient.id}
                    className="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-sm transition-colors hover:bg-[var(--surface-hover)]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={updateShare.isPending}
                      onChange={(e) => toggleRecipient(recipient.id, e.target.checked)}
                      className="h-4 w-4 shrink-0 accent-[var(--primary)]"
                    />
                    <span className="truncate font-medium text-[var(--text)]">@{recipient.username}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="flex items-start justify-between gap-4 rounded-[var(--radius-md)] border p-3.5">
        <div className="min-w-0 space-y-0.5">
          <label htmlFor="share-answers-switch" className="text-sm font-semibold text-[var(--text)] cursor-pointer">
            Cho xem đáp án sau khi nộp bài
          </label>
          <p className="text-xs text-[var(--text-muted)]">
            {isSharing && allowAnswers
              ? 'Người nhận sẽ thấy đáp án đúng ở trang kết quả sau khi nộp bài.'
              : 'Người nhận chỉ thấy điểm và câu họ chọn đúng/sai, không xem được đáp án gốc.'}
          </p>
        </div>
        <Switch
          id="share-answers-switch"
          checked={isSharing && allowAnswers}
          disabled={!isSharing || updateShare.isPending}
          onCheckedChange={setAllowAnswers}
        />
      </div>

      <DialogFooter className="flex-wrap gap-2">
        {currentlyShared && (
          <Button
            type="button"
            variant="ghost"
            className="mr-auto text-[var(--destroy-text)] hover:bg-[var(--destroy-soft)] hover:text-[var(--destroy-text)]"
            disabled={updateShare.isPending}
            onClick={() => { void handleTurnOff(); }}
          >
            Tắt chia sẻ
          </Button>
        )}
        <Button type="button" variant="outline" disabled={updateShare.isPending} onClick={onClose}>
          Hủy
        </Button>
        <Button type="submit" disabled={updateShare.isPending}>
          Lưu chia sẻ
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ShareDialog({
  open,
  onOpenChange,
  kind,
  targetId,
  targetName,
}: ShareDialogProps) {
  const configQ = useShareConfig(kind, targetId, open);
  const recipientsQ = useShareRecipients(open);

  const isLoading = configQ.isLoading || recipientsQ.isLoading;
  const isError = configQ.isError || recipientsQ.isError;
  const errorMessage =
    (configQ.error instanceof Error && configQ.error.message) ||
    (recipientsQ.error instanceof Error && recipientsQ.error.message) ||
    'Không tải được cài đặt chia sẻ.';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{kind === 'subject' ? 'Chia sẻ môn học' : 'Chia sẻ bộ đề'}</DialogTitle>
          <DialogDescription>
            <span className="font-medium text-[var(--text)]">{targetName}</span> — Người nhận chỉ có quyền làm đề (không thể sửa, xóa, xem trước đáp án hay xuất file).
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="mt-4 space-y-3">
            <div className="h-16 animate-pulse rounded-[var(--radius-md)] bg-[var(--surface-muted)]" />
            <div className="h-28 animate-pulse rounded-[var(--radius-md)] bg-[var(--surface-muted)]" />
          </div>
        ) : isError || !configQ.data || !recipientsQ.data ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-[var(--destroy-text)]">{errorMessage}</p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Đóng
              </Button>
              <Button
                type="button"
                onClick={() => {
                  void configQ.refetch();
                  void recipientsQ.refetch();
                }}
              >
                Thử lại
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <ShareDialogForm
            key={`${kind}:${targetId}:${configQ.dataUpdatedAt}`}
            kind={kind}
            targetId={targetId}
            initialConfig={configQ.data}
            recipients={recipientsQ.data}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
