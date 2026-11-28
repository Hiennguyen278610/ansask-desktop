import type { Id, ShareKind } from '@/domain/types';

export const shareKeys = {
  all: ['shares'] as const,
  recipients: () => [...shareKeys.all, 'recipients'] as const,
  config: (kind: ShareKind, id: Id) => [...shareKeys.all, 'config', kind, id] as const,
  sharedList: (query?: string) => [...shareKeys.all, 'shared-list', query?.trim() ?? ''] as const,
};
