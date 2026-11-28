import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ChevronRight, Plus, RefreshCw, Search, Share2 } from 'lucide-react';
import type { SharedExam, Subject } from '@/domain/types';
import { ShareDialog } from '@/features/share/components/ShareDialog';
import { CreateSubjectDialog } from '@/features/subject/components/CreateSubjectDialog';
import { SubjectCard } from '@/features/subject/components/SubjectCard';
import { HeaderActions } from '@/layouts/AppLayout/MainContent/HeaderSlot';
import { useSharedLibrary } from '@/services/share/queries';
import { useDeleteSubject, useSubjectList } from '@/services/subject/queries';
import { InfiniteGrid } from '@/shared/components/data/InfiniteGrid';
import { EmptyState } from '@/shared/components/feedback/EmptyState';
import { GridSkeleton } from '@/shared/components/feedback/GridSkeleton';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { useDebouncedValue } from '@/shared/hooks/useDebouncedValue';
import { useGridColumns } from '@/shared/hooks/useMobile';
import { cn } from '@/shared/lib/cn';

function SharedExamCard({ exam }: { exam: SharedExam }) {
  const navigate = useNavigate();

  return (
    <div className="relative h-36 rounded-[var(--radius-lg)] bg-[var(--surface)] transition-all hover:outline-2 hover:outline-[var(--primary)]">
      <button
        type="button"
        onClick={() =>
          navigate({
            to: '/exams/$subjectId/$examId',
            params: { subjectId: exam.subjectId, examId: exam.id },
          })
        }
        className="flex h-full w-full flex-col justify-between rounded-[var(--radius-lg)] p-4 text-left focus-visible:outline-2 focus-visible:outline-[var(--primary)] cursor-pointer"
      >
        <div className="min-w-0 space-y-1">
          <h3 className="line-clamp-1 text-base font-semibold text-[var(--text)]">{exam.title}</h3>
          <p className="truncate text-xs text-[var(--text-muted)]">
            {exam.subjectName} • Từ @{exam.ownerUsername}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--text-muted)]">
          <span>{exam.questionCount} câu hỏi</span>
          {exam.allowAnswersAfterSubmit && (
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
    </div>
  );
}

export function SubjectListPage() {
  const isWeb = import.meta.env.MODE === 'web';
  const [tab, setTab] = useState<'mine' | 'shared'>('mine');
  const [createOpen, setCreateOpen] = useState(false);
  const [shareTarget, setShareTarget] = useState<Subject | null>(null);
  const [search, setSearch] = useState('');
  const debouncedQuery = useDebouncedValue(search, 250);

  const q = useSubjectList(tab === 'mine' ? debouncedQuery : undefined);
  const sharedQ = useSharedLibrary(isWeb, tab === 'shared' ? debouncedQuery : undefined);
  const del = useDeleteSubject();
  const gridCols = useGridColumns();

  const sharedSubjects = sharedQ.data?.subjects ?? [];
  const sharedExams = sharedQ.data?.exams ?? [];
  const sharedTotal = sharedSubjects.length + sharedExams.length;
  const hasSearch = Boolean(debouncedQuery.trim());

  return (
    <>
      <HeaderActions>
        <div className="relative min-w-0 flex-1 md:w-60 md:flex-none">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-[var(--text-subtle)]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isWeb && tab === 'shared'
                ? 'Tìm môn học, bộ đề được chia sẻ...'
                : 'Tìm kiếm môn học...'
            }
            className="pl-8"
          />
        </div>
        {(!isWeb || tab === 'mine') && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Tạo môn học
          </Button>
        )}
      </HeaderActions>

      {isWeb && (
        <div className="mb-4 flex items-center gap-2" role="tablist" aria-label="Thư viện đề bài">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'mine'}
            onClick={() => setTab('mine')}
            className={cn(
              'rounded-[var(--radius-md)] px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer',
              tab === 'mine'
                ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                : 'bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]',
            )}
          >
            Của tôi
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'shared'}
            onClick={() => setTab('shared')}
            className={cn(
              'inline-flex items-center gap-2 rounded-[var(--radius-md)] px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer',
              tab === 'shared'
                ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                : 'bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]',
            )}
          >
            <span>Được chia sẻ với tôi</span>
            {sharedTotal > 0 && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none',
                  tab === 'shared'
                    ? 'bg-white/20 text-[var(--primary-foreground)]'
                    : 'bg-[var(--primary-soft)] text-[var(--primary-text)]',
                )}
              >
                {sharedTotal}
              </span>
            )}
          </button>
        </div>
      )}

      {!isWeb || tab === 'mine' ? (
        <InfiniteGrid
          items={q.items}
          columns={gridCols}
          rowHeight={144}
          getKey={(s) => s.id}
          renderItem={(s) => (
            <SubjectCard
              subject={s}
              canRename
              onShare={isWeb ? () => setShareTarget(s) : undefined}
              onDelete={() => del.mutateAsync(s.id)}
            />
          )}
          hasNextPage={q.hasNextPage}
          isFetchingNextPage={q.isFetchingNextPage}
          isError={q.isError}
          fetchNextPage={q.fetchNextPage}
          retry={() => void q.refetch()}
          isLoading={q.isLoading}
          empty={
            <EmptyState
              title={hasSearch ? 'Không tìm thấy môn học phù hợp' : 'Chưa có môn học nào'}
              description={
                hasSearch
                  ? 'Thử tìm với từ khóa khác.'
                  : 'Nhấn “Tạo môn học” ở góc phải để bắt đầu.'
              }
            />
          }
        />
      ) : sharedQ.isLoading ? (
        <GridSkeleton columns={gridCols} count={gridCols * 2} />
      ) : sharedQ.isError ? (
        <EmptyState
          title="Không tải được danh sách được chia sẻ"
          description={
            sharedQ.error instanceof Error ? sharedQ.error.message : 'Vui lòng thử lại sau.'
          }
          action={
            <Button type="button" onClick={() => void sharedQ.refetch()}>
              <RefreshCw className="h-4 w-4" />
              Thử lại
            </Button>
          }
        />
      ) : sharedTotal === 0 ? (
        <EmptyState
          icon={<Share2 className="h-6 w-6" />}
          title={
            hasSearch
              ? 'Không tìm thấy nội dung được chia sẻ phù hợp'
              : 'Chưa có môn học hay bộ đề nào được chia sẻ'
          }
          description={
            hasSearch
              ? 'Thử tìm với từ khóa khác.'
              : 'Khi tài khoản khác chia sẻ môn học hoặc bộ đề cho bạn, chúng sẽ xuất hiện tại đây.'
          }
        />
      ) : (
        <div className="space-y-6">
          {sharedSubjects.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[var(--text-muted)]">
                Môn học được chia sẻ ({sharedSubjects.length})
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {sharedSubjects.map((s) => (
                  <SubjectCard key={s.id} subject={s} canRename={false} />
                ))}
              </div>
            </section>
          )}

          {sharedExams.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[var(--text-muted)]">
                Bộ đề được chia sẻ ({sharedExams.length})
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {sharedExams.map((e) => (
                  <SharedExamCard key={e.id} exam={e} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <CreateSubjectDialog open={createOpen} onOpenChange={setCreateOpen} />
      {isWeb && shareTarget && (
        <ShareDialog
          open={shareTarget !== null}
          onOpenChange={(open) => {
            if (!open) setShareTarget(null);
          }}
          kind="subject"
          targetId={shareTarget.id}
          targetName={shareTarget.name}
        />
      )}
    </>
  );
}
