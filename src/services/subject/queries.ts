import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Id, Subject, TimeCursor } from '@/domain/types';
import { useCursorInfiniteQuery } from '@/shared/hooks/useCursorInfiniteQuery';
import { attemptKeys } from '../attempt/keys';
import { invalidate } from '../invalidate';
import { sessionKeys } from '../session/keys';
import { statsKeys } from '../stats/keys';
import { trashKeys } from '../trash/keys';
import { subjectKeys } from './keys';
import { subjectService } from './service';

export const subjectDetailOptions = (id: Id) =>
  queryOptions({
    queryKey: subjectKeys.detail(id),
    queryFn: ({ signal }) => subjectService.get(id, signal),
    enabled: import.meta.env.MODE === 'web' && Boolean(id),
  });

export const useSubjectList = (query?: string) => {
  const trimmed = query?.trim() || undefined;
  return useCursorInfiniteQuery<Subject, TimeCursor>({
    queryKey: subjectKeys.list(trimmed),
    fetchPage: (p, signal) => subjectService.list({ ...p, query: trimmed }, signal),
  });
};

export const useSubject = (id: Id) => useQuery(subjectDetailOptions(id));

export function useCreateSubject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; icon: string }) => subjectService.create(input),
    onSuccess: (created) => {
      qc.setQueryData(subjectKeys.detail(created.id), created);
      return invalidate(qc, [subjectKeys.lists(), statsKeys.all]);
    },
  });
}

export function useRenameSubject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { id: Id; name: string; icon?: string }) =>
      subjectService.rename(p.id, p.name, p.icon),
    onSuccess: (updated) => {
      qc.setQueryData(subjectKeys.detail(updated.id), updated);
      return invalidate(qc, [subjectKeys.lists(), attemptKeys.all, statsKeys.all]);
    },
  });
}

export function useDeleteSubject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: Id) => subjectService.softDelete(id),
    onSuccess: (_res, id) => {
      qc.removeQueries({ queryKey: subjectKeys.detail(id) });
      return invalidate(qc, [subjectKeys.lists(), sessionKeys.all, trashKeys.all, statsKeys.all]);
    },
  });
}
