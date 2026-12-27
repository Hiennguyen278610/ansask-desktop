import { media } from '@/platform/media';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

export const examDetailOptions = (id: Id) =>
  queryOptions({
    queryKey: examKeys.detail(id),
    queryFn: ({ signal }) => examService.get(id, signal),
    enabled: Boolean(id),
  });

export const examQuestionsOptions = (examId: Id) =>
  queryOptions({
    queryKey: examKeys.questions(examId),
    queryFn: ({ signal }) => questionService.listAll(examId, signal),
    enabled: Boolean(examId),
  });

export const examReviewOptions = (examId: Id) =>
  queryOptions({
    queryKey: examKeys.review(examId),
    queryFn: ({ signal }) => questionService.review(examId, signal),
    enabled: Boolean(examId),
  });

export const useExamList = (subjectId: Id, query?: string) => {
  const trimmed = query?.trim() || undefined;
  return useCursorInfiniteQuery<ExamSummary, TimeCursor>({
    queryKey: examKeys.list(subjectId, trimmed),
    fetchPage: (p, signal) => examService.list({ subjectId, query: trimmed, ...p }, signal),
  });
};

export const useExam = (id: Id) => useQuery(examDetailOptions(id));

export const useExamQuestions = (examId: Id, enabled = true) =>
  useQuery({
    ...examQuestionsOptions(examId),
    enabled: Boolean(examId) && enabled,
  });

export const useExamReview = (examId: Id, enabled: boolean) =>
  useQuery({
    ...examReviewOptions(examId),
    enabled: Boolean(examId) && enabled,
  });

export function useCreateExam(subjectId: Id) {
  const qc = useQueryClient();
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const mutation = useMutation({
    mutationFn: async (input: ExamInput) => {
      setProgress(null);
      if (media) await media.checkImages(input.questions);
      try { return await examService.create(subjectId, input, setProgress); }
      finally { setProgress(null); }
    },
    onSuccess: (created) => {
      qc.setQueryData(examKeys.detail(created.id), created);
      return invalidate(qc, [examKeys.lists(), subjectKeys.lists(), statsKeys.all]);
    },
  });
  return { ...mutation, progress };
}

export function useUpdateExam(subjectId: Id, examId: Id) {
  const qc = useQueryClient();
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const mutation = useMutation({
    mutationFn: async (input: ExamInput) => {
      setProgress(null);
      if (media) await media.checkImages(input.questions);
      try { return await examService.update(examId, input, setProgress); }
      finally { setProgress(null); }
    },
    onSuccess: (updated) => {
      qc.setQueryData(examKeys.detail(examId), updated);
      qc.setQueryData(sessionKeys.detail(examId), null);
      return invalidate(qc, [
        examKeys.list(subjectId),
        examKeys.lists(),
        examKeys.questions(examId),
        examKeys.review(examId),
        subjectKeys.lists(),
        statsKeys.all,
      ]);
    },
  });
  return { ...mutation, progress };
}

export function useRenameExam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { id: Id; title: string }) => examService.rename(p.id, p.title),
    onSuccess: (updated) => {
      qc.setQueryData(examKeys.detail(updated.id), updated);
      return invalidate(qc, [
        examKeys.list(updated.subjectId),
        examKeys.lists(),
        attemptKeys.all,
        statsKeys.all,
      ]);
    },
  });
}

export function useDeleteExam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: Id) => examService.softDelete(id),
    onSuccess: (_res, id) => {
      qc.removeQueries({ queryKey: examKeys.detail(id) });
      qc.removeQueries({ queryKey: examKeys.questions(id) });
      qc.removeQueries({ queryKey: examKeys.review(id) });
      return invalidate(qc, [examKeys.lists(), sessionKeys.all, subjectKeys.lists(), trashKeys.all, statsKeys.all]);
    },
  });
}
