import { media } from '@/platform/media';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { sessionService } from '@/services/session/service';
import { Button } from '@/shared/components/ui/button';
import { cn } from '@/shared/lib/cn';
import { useSessionStore } from '../store/session.store';

const LETTERS = 'ABCDEFGHIJ';

export function FlashcardView({ onFinish }: { onFinish: () => void }) {
  const session = useSessionStore((s) => s.session);
  const answers = useSessionStore((s) => s.answers);
  const index = useSessionStore((s) => s.index);
  const wrongHint = useSessionStore((s) => s.wrongHint);
  const select = useSessionStore((s) => s.select);
  const confirm = useSessionStore((s) => s.confirm);
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);

  if (!session) return null;
  const q = session.questions[index];
  if (!q) return null;

  const selectedId = answers[q.id] ?? null;

  const handleConfirm = async () => {
    if (!selectedId || inFlight.current) return;
    if (import.meta.env.MODE !== 'web') {
      if (confirm() === 'finished') onFinish();
      return;
    }
    inFlight.current = true;
    setPending(true);
    try {
      const { correct } = await sessionService.checkFlashcard({ examId: session.examId, startedAt: session.startedAt, questionId: q.id, optionId: selectedId });
      const current = useSessionStore.getState();
      if (current.session?.startedAt !== session.startedAt || current.index !== index) return;
      if (confirm(correct) === 'finished') onFinish();
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : 'Không thể kiểm tra đáp án.');
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-24 md:p-6 md:pb-6">
        <div className="mx-auto max-w-2xl rounded-[var(--radius-lg)] bg-[var(--surface)] p-4 shadow-[var(--shadow-elevated)] md:p-6">
          <div className="flex items-start gap-2.5" style={media?.layout(q.content)}>
            <span className="shrink-0 rounded-[var(--radius-sm)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text-muted)]">
              Câu {index + 1}
            </span>
            <p className="whitespace-pre-wrap text-base font-medium text-[var(--text)]">
              {media ? <media.Content text={q.content} /> : q.content}
            </p>
          </div>

          <div className="mt-5 space-y-2.5">
            {q.options.map((opt, oi) => {
              const checked = selectedId === opt.id;
              return (
                <label
                  key={opt.id}
                  className={cn(
                    'flex items-start gap-3 rounded-[5px] px-4 py-3 text-sm transition-colors cursor-pointer',
                    checked
                      ? 'bg-[var(--primary-soft)]'
                      : 'border bg-transparent hover:border-[var(--primary)]',
                  )}
                >
                  <input
                    type="radio"
                    name={`flashcard-${q.id}`}
                    checked={checked}
                    disabled={pending}
                    onChange={() => select(q.id, opt.id)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--primary)]"
                  />
                  <span className="shrink-0 font-semibold text-[var(--text-muted)]">
                    {LETTERS[oi] ?? oi + 1}.
                  </span>
                  <span className="whitespace-pre-wrap text-[var(--text)]">{opt.content}</span>
                </label>
              );
            })}
          </div>

          {/* Mobile: message + confirm button right below question & options so bottom bar never covers it */}
          <div className="mt-5 flex items-center justify-between gap-3 border-t pt-4 md:hidden">
            <p className={cn('text-sm font-medium text-[var(--destroy-text)]', !wrongHint && 'invisible')}>
              Sai rồi, thử lại lần nữa
            </p>
            <Button type="button" disabled={selectedId == null || pending} onClick={handleConfirm}>
              Xác nhận
            </Button>
          </div>
        </div>
      </div>

      {/* Desktop footer */}
      <footer className="hidden h-16 shrink-0 items-center justify-between gap-3 bg-[var(--surface)] px-6 md:flex">
        <p className={cn('text-sm font-medium text-[var(--destroy-text)]', !wrongHint && 'invisible')}>
          Sai rồi, thử lại lần nữa
        </p>
        <Button type="button" disabled={selectedId == null || pending} onClick={handleConfirm}>
          Xác nhận
        </Button>
      </footer>
    </div>
  );
}
