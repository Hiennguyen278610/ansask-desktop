import type { Id } from '@/domain/types';

export const subjectKeys = {
  all: ['subjects'] as const,
  lists: () => [...subjectKeys.all, 'list'] as const,
  list: (query?: string) => [...subjectKeys.lists(), query?.trim() ?? ''] as const,
  detail: (id: Id) => [...subjectKeys.all, 'detail', id] as const,
};
