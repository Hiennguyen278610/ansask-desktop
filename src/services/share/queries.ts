import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Id, ShareConfig, ShareKind } from '@/domain/types';
import { examKeys } from '../exam/keys';
import { invalidate } from '../invalidate';
import { subjectKeys } from '../subject/keys';
import { shareKeys } from './keys';
import { shareService } from './service';

export const useShareRecipients = (enabled: boolean) =>
  useQuery({
    queryKey: shareKeys.recipients(),
    queryFn: ({ signal }) => shareService.recipients(signal),
    enabled: import.meta.env.MODE === 'web' && enabled,
  });

export const useShareConfig = (kind: ShareKind, id: Id, enabled: boolean) =>
  useQuery({
    queryKey: shareKeys.config(kind, id),
    queryFn: ({ signal }) => shareService.get(kind, id, signal),
    enabled: import.meta.env.MODE === 'web' && Boolean(id) && enabled,
  });

export function useUpdateShare(kind: ShareKind, id: Id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (config: ShareConfig) => shareService.set(kind, id, config),
    onSuccess: (updated) => {
      qc.setQueryData(shareKeys.config(kind, id), updated);
      return invalidate(qc, [subjectKeys.all, examKeys.all]);
    },
  });
}

export const useSharedLibrary = (enabled: boolean, query?: string) => {
  const trimmed = query?.trim() || undefined;
  return useQuery({
    queryKey: shareKeys.sharedList(trimmed),
    queryFn: ({ signal }) => shareService.sharedList(trimmed, signal),
    placeholderData: keepPreviousData,
    enabled: import.meta.env.MODE === 'web' && enabled,
  });
};
