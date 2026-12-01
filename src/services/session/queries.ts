import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Id } from '@/domain/types';
import { invalidate } from '../invalidate';
import { sessionKeys } from './keys';
import { sessionService, type SessionSaveInput } from './service';

export const useSessionDraft = (examId: Id, enabled = true) =>
  useQuery({
    queryKey: sessionKeys.detail(examId),
    queryFn: ({ signal }) => sessionService.get(examId, signal),
    enabled: Boolean(examId) && enabled,
  });

export function useSaveSessionDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SessionSaveInput) => sessionService.save(input),
    onSuccess: (_res, vars) => invalidate(qc, [sessionKeys.detail(vars.examId)]),
  });
}

export function useDeleteSessionDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (examId: Id) => sessionService.delete(examId),
    onSuccess: (_res, examId) => {
      qc.setQueryData(sessionKeys.detail(examId), null);
    },
  });
}
