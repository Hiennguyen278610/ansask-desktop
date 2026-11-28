import type { Id, ShareConfig, SharedLibrary, ShareKind, ShareRecipient } from '@/domain/types';
import { call } from '@/shared/api/client';

export const shareService = {
  recipients: () => call<ShareRecipient[]>('share_recipients', { req: {} }),
  get: (kind: ShareKind, id: Id) => call<ShareConfig>('share_get', { req: { kind, id } }),
  set: (kind: ShareKind, id: Id, config: ShareConfig) =>
    call<ShareConfig>('share_set', { req: { kind, id, ...config } }),
  sharedList: (query?: string) =>
    call<SharedLibrary>('shared_list', { req: query ? { query } : {} }),
};
