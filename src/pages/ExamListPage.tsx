import { media } from '@/platform/media';
import { useState } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, Plus, Search, Share2, Upload } from 'lucide-react';
import type { ExamSummary } from '@/domain/types';
import { ExamCard } from '@/features/exam/components/ExamCard';
import { ImportErrorDialog } from '@/features/exam/components/ImportErrorDialog';
import { useExamIO } from '@/features/exam/hooks/useExamIO';
import { ShareDialog } from '@/features/share/components/ShareDialog';
import { HeaderActions } from '@/layouts/AppLayout/MainContent/HeaderSlot';
import { useDeleteExam, useExamList } from '@/services/exam/queries';
import { useSubject } from '@/services/subject/queries';
import { InfiniteGrid } from '@/shared/components/data/InfiniteGrid';
import { EmptyState } from '@/shared/components/feedback/EmptyState';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { useDebouncedValue } from '@/shared/hooks/useDebouncedValue';
import { useGridColumns, useIsMobile } from '@/shared/hooks/useMobile';

export function ExamListPage() {
  const isWeb = import.meta.env.MODE === 'web';
  const { subjectId } = useParams({ from: '/_app/exams/$subjectId' });
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [shareSubjectOpen, setShareSubjectOpen] = useState(false);
  const [shareExamTarget, setShareExamTarget] = useState<ExamSummary | null>(null);
  const debouncedQuery = useDebouncedValue(search, 250);
  const subjectQ = useSubject(subjectId);
  const q = useExamList(subjectId, debouncedQuery);
  const del = useDeleteExam();
  const { importExam, isImporting, importErrors, clearImportErrors } = useExamIO(subjectId);
  const isMobile = useIsMobile();
  const gridCols = useGridColumns();

  const subject = subjectQ.data;
  const isOwner = !isWeb || (subject ? subject.isOwner !== false : false);
  const isSharedSubject = isWeb && subject?.isOwner === false;

  if (isWeb && q.isError && q.items.length === 0) {
    return (
      <EmptyState
        title="Không thể truy cập môn học này"
        description={
          q.error instanceof Error
            ? q.error.message
            : 'Môn học không tồn tại hoặc bạn không có quyền xem.'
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
        <div className="relative basis-full sm:min-w-0 sm:basis-auto sm:flex-1 md:w-60 md:flex-none">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-[var(--text-subtle)]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm kiếm bộ đề..."
            className="pl-8"
          />
        </div>
        {isWeb && isOwner && (
          <Button
            variant="outline"
            size={isMobile ? 'icon' : 'default'}
            aria-label="Chia sẻ môn học"
            title="Chia sẻ môn học"
            disabled={!subject}
            onClick={() => setShareSubjectOpen(true)}
          >
            <Share2 className="h-4 w-4" />
            {!isMobile && 'Chia sẻ môn'}
          </Button>
        )}
        {isOwner && (
          <Button
            variant={isMobile ? 'default' : 'outline'}
            onClick={importExam}
            disabled={isImporting}
          >
            <Upload className="h-4 w-4" />
            Nhập bộ đề
          </Button>
        )}
        {isOwner && (!isMobile || isWeb || !!media) && (
          <Button onClick={() => navigate({ to: '/exams/$subjectId/new', params: { subjectId } })}>
            <Plus className="h-4 w-4" />
            Tạo đề
          </Button>
        )}
      </HeaderActions>

      {isSharedSubject && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] bg-[var(--primary-soft)] px-4 py-2.5 text-sm text-[var(--primary-text)]">
          <span className="font-medium">
            Được chia sẻ bởi @{subject?.ownerUsername ?? 'người dùng'} • Chỉ làm đề
            {subject?.allowAnswersAfterSubmit ? ' • Xem đáp án sau khi nộp bài' : ''}
          </span>
        </div>
      )}

      <InfiniteGrid
        items={q.items}
        columns={gridCols}
        rowHeight={144}
        getKey={(e) => e.id}
        renderItem={(e) => (
          <ExamCard
            exam={e}
            canRename={isOwner}
            onShare={isWeb && isOwner ? () => setShareExamTarget(e) : undefined}
            onDelete={isOwner ? () => del.mutateAsync(e.id) : undefined}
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
            title={debouncedQuery.trim() ? 'Không tìm thấy bộ đề phù hợp' : 'Chưa có bộ đề nào'}
            description={
              debouncedQuery.trim()
                ? 'Thử tìm với từ khóa khác.'
                : !isOwner
                  ? 'Chủ môn học chưa thêm bộ đề nào vào môn này.'
                  : isMobile && !isWeb && !media
                    ? 'Nhấn “Nhập bộ đề” để nhập bộ đề TXT hoặc JSON từ máy tính.'
                    : 'Bạn có thể nhập nhiều bộ đề từ file TXT/JSON hoặc tạo đề mới.'
            }
          />
        }
      />

      <ImportErrorDialog errors={importErrors} onClose={clearImportErrors} />
      {isWeb && isOwner && subject && (
        <ShareDialog
          open={shareSubjectOpen}
          onOpenChange={setShareSubjectOpen}
          kind="subject"
          targetId={subject.id}
          targetName={subject.name}
        />
      )}
      {isWeb && isOwner && shareExamTarget && (
        <ShareDialog
          open={shareExamTarget !== null}
          onOpenChange={(open) => {
            if (!open) setShareExamTarget(null);
          }}
          kind="exam"
          targetId={shareExamTarget.id}
          targetName={shareExamTarget.title}
        />
      )}
    </>
  );
}
