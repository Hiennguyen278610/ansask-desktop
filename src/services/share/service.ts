import type { Id, ShareConfig, SharedLibrary, ShareKind, ShareRecipient } from '@/domain/types';
import { call } from '@/shared/api/client';

export const shareService = {
  recipients: (signal?: AbortSignal) =>
    call<ShareRecipient[]>('share_recipients', { req: {} }, { signal }),
  get: (kind: ShareKind, id: Id, signal?: AbortSignal) =>
    call<ShareConfig>('share_get', { req: { kind, id } }, { signal }),
  set: (kind: ShareKind, id: Id, config: ShareConfig) =>
    call<ShareConfig>('share_set', { req: { kind, id, ...config } }),
  sharedList: (query?: string, signal?: AbortSignal) =>
    call<SharedLibrary>('shared_list', { req: query ? { query } : {} }, { signal }),
};
