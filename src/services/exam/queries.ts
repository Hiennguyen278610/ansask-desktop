import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ExamInput, ExamSummary, Id, TimeCursor } from '@/domain/types';
import { useCursorInfiniteQuery } from '@/shared/hooks/useCursorInfiniteQuery';
import { invalidate } from '../invalidate';
import { attemptKeys } from '../attempt/keys';
import { questionService } from '../question/service';
import { sessionKeys } from '../session/keys';
import { statsKeys } from '../stats/keys';
import { subjectKeys } from '../subject/keys';
import { trashKeys } from '../trash/keys';
import { examKeys } from './keys';
import { examService } from './service';
import type { UploadProgress } from './upload';

export const useExamList = (subjectId: Id, query?: string) => {
  const trimmed = query?.trim() || undefined;
  return useCursorInfiniteQuery<ExamSummary, TimeCursor>({
    queryKey: examKeys.list(subjectId, trimmed),
    fetchPage: (p) => examService.list({ subjectId, query: trimmed, ...p }),
  });
};

export const useExam = (id: Id) =>
  useQuery({
    queryKey: examKeys.detail(id),
    queryFn: () => examService.get(id),
    enabled: Boolean(id),
  });

export const useExamQuestions = (examId: Id, enabled = true) =>
  useQuery({
    queryKey: examKeys.questions(examId),
    queryFn: () => questionService.listAll(examId),
    enabled: Boolean(examId) && enabled,
  });

export const useExamReview = (examId: Id, enabled: boolean) => useQuery({
  queryKey: examKeys.review(examId), queryFn: () => questionService.review(examId), enabled: Boolean(examId) && enabled,
});

export function useCreateExam(subjectId: Id) {
  const qc = useQueryClient();
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const mutation = useMutation({
    mutationFn: async (input: ExamInput) => {
      setProgress(null);
      try { return await examService.create(subjectId, input, setProgress); }
      finally { setProgress(null); }
    },
    onSuccess: () =>
      invalidate(qc, [examKeys.lists(), subjectKeys.lists(), statsKeys.all]),
  });
  return { ...mutation, progress };
}

export function useUpdateExam(subjectId: Id, examId: Id) {
  const qc = useQueryClient();
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const mutation = useMutation({
    mutationFn: async (input: ExamInput) => {
      setProgress(null);
      try { return await examService.update(examId, input, setProgress); }
      finally { setProgress(null); }
    },
    onSuccess: () =>
      invalidate(qc, [
        examKeys.list(subjectId),
        examKeys.lists(),
        examKeys.detail(examId),
        examKeys.questions(examId),
        examKeys.review(examId),
        sessionKeys.detail(examId),
        subjectKeys.lists(),
        statsKeys.all,
      ]),
  });
  return { ...mutation, progress };
}

export function useRenameExam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { id: Id; title: string }) => examService.rename(p.id, p.title),
    onSuccess: (updated) =>
      invalidate(qc, [
        examKeys.list(updated.subjectId),
        examKeys.lists(),
        examKeys.detail(updated.id),
        attemptKeys.all,
        statsKeys.all,
      ]),
  });
}

export function useDeleteExam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: Id) => examService.softDelete(id),
    onSuccess: () =>
      invalidate(qc, [examKeys.lists(), sessionKeys.all, subjectKeys.lists(), trashKeys.all, statsKeys.all]),
  });
}
