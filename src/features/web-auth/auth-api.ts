import { AppError, fetchWithTimeout } from '@/shared/api/client';

export type Role = 'admin' | 'user';
export type User = {
  id: string;
  username: string;
  role: Role;
  active: 0 | 1;
  email: string | null;
  permissions: number;
  mustChangePassword: 0 | 1;
};
export type SessionExpiry = { expiresAt: number; serverNow: number };
export type SessionUser = User & SessionExpiry;

export class AuthError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function authRequest<T>(path: string, method = 'GET', input?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetchWithTimeout(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: input === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: input === undefined ? undefined : JSON.stringify(input),
    });
  } catch (error) {
    if (error instanceof AppError && error.code === 'TIMEOUT') {
      throw new AuthError(408, error.message);
    }
    throw error;
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new AuthError(response.status, payload?.message ?? 'Không thể xử lý yêu cầu.');
  if (payload === null) throw new Error('Phản hồi máy chủ không hợp lệ.');
  return payload;
}

export function errorMessage(error: unknown) {
  return error instanceof AuthError ? error.message : 'Không thể kết nối với máy chủ. Hãy thử lại.';
}
