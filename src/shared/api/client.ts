import { invoke } from '@tauri-apps/api/core';
import { buildLoginUrl } from '@/domain/login-redirect';
import { webPermissionDeniedEvent } from './web-account';

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

let redirectingToLogin = false;

export async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (import.meta.env.MODE === 'web') {
    const response = await fetch(`/api/desktop/${encodeURIComponent(cmd)}`, {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args?.req ?? {}),
    });
    if (response.status === 401 && !redirectingToLogin) {
      redirectingToLogin = true;
      window.location.replace(buildLoginUrl(`${window.location.pathname}${window.location.search}`));
    }
    if (response.status === 403) window.dispatchEvent(new Event(webPermissionDeniedEvent));
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new AppError(String(response.status), payload?.message ?? 'Không thể tải dữ liệu.');
    return payload as T;
  }
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    const x = e as { code?: string; message?: string };
    throw new AppError(x?.code ?? 'UNKNOWN', x?.message ?? String(e));
  }
}
