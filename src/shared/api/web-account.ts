import { createContext, useContext } from 'react';
import type { WebPermission } from '@/domain/web-permissions';

export const webPermissionDeniedEvent = 'ansask:web-permission-denied';

export const WebAccount = createContext<{
  username: string;
  admin: boolean;
  permissions: number;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
} | null>(null);

// Every authenticated Web account owns and fully manages its own personal library.
// Per-resource write access is gated by resource ownership (`isOwner !== false`).
export function useWebPermission(permission: WebPermission) {
  const account = useContext(WebAccount);
  return Boolean(permission) && (account === null || Boolean(account.username));
}
