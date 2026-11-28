import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Id, ShareConfig, ShareKind } from '@/domain/types';
import { examKeys } from '../exam/keys';
import { invalidate } from '../invalidate';
import { subjectKeys } from '../subject/keys';
import { shareKeys } from './keys';
import { shareService } from './service';

export const useShareRecipients = (enabled: boolean) =>
  useQuery({
    queryKey: shareKeys.recipients(),
    queryFn: () => shareService.recipients(),
    enabled: import.meta.env.MODE === 'web' && enabled,
  });

export const useShareConfig = (kind: ShareKind, id: Id, enabled: boolean) =>
  useQuery({
    queryKey: shareKeys.config(kind, id),
    queryFn: () => shareService.get(kind, id),
    enabled: import.meta.env.MODE === 'web' && Boolean(id) && enabled,
  });

export function useUpdateShare(kind: ShareKind, id: Id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (config: ShareConfig) => shareService.set(kind, id, config),
    onSuccess: () =>
      invalidate(qc, [shareKeys.config(kind, id), subjectKeys.all, examKeys.all]),
  });
}

export const useSharedLibrary = (enabled: boolean, query?: string) => {
  const trimmed = query?.trim() || undefined;
  return useQuery({
    queryKey: shareKeys.sharedList(trimmed),
    queryFn: () => shareService.sharedList(trimmed),
    enabled: import.meta.env.MODE === 'web' && enabled,
  });
};
