import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Id, Subject, TimeCursor } from '@/domain/types';
import { useCursorInfiniteQuery } from '@/shared/hooks/useCursorInfiniteQuery';
import { attemptKeys } from '../attempt/keys';
import { invalidate } from '../invalidate';
import { sessionKeys } from '../session/keys';
import { statsKeys } from '../stats/keys';
import { trashKeys } from '../trash/keys';
import { subjectKeys } from './keys';
import { subjectService } from './service';

export const useSubjectList = (query?: string) => {
  const trimmed = query?.trim() || undefined;
  return useCursorInfiniteQuery<Subject, TimeCursor>({
    queryKey: subjectKeys.list(trimmed),
    fetchPage: (p) => subjectService.list({ ...p, query: trimmed }),
  });
};

export const useSubject = (id: Id) =>
  useQuery({
    queryKey: subjectKeys.detail(id),
    queryFn: () => subjectService.get(id),
    enabled: import.meta.env.MODE === 'web' && Boolean(id),
  });

export function useCreateSubject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; icon: string }) => subjectService.create(input),
    onSuccess: () => invalidate(qc, [subjectKeys.lists(), statsKeys.all]),
  });
}

export function useRenameSubject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { id: Id; name: string; icon?: string }) =>
      subjectService.rename(p.id, p.name, p.icon),
    onSuccess: () => invalidate(qc, [subjectKeys.all, attemptKeys.all, statsKeys.all]),
  });
}

export function useDeleteSubject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: Id) => subjectService.softDelete(id),
    onSuccess: () => invalidate(qc, [subjectKeys.all, sessionKeys.all, trashKeys.all, statsKeys.all]),
  });
}
