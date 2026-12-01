import { invoke } from '@tauri-apps/api/core';
import { buildLoginUrl } from '@/domain/login-redirect';
import { webPermissionDeniedEvent } from './web-account';

export const REQUEST_TIMEOUT_MS = 30_000;

export interface CallOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function isAbortError(error: unknown): boolean {
  return (error instanceof DOMException || error instanceof Error) && error.name === 'AbortError';
}

export function isRetryableError(error: unknown): boolean {
  if (isAbortError(error)) return false;
  if (error instanceof TypeError) return true;
  if (error instanceof AppError) {
    if (error.code === 'TIMEOUT') return true;
    const status = Number(error.code);
    return status === 408 || status === 429 || status >= 500;
  }
  return false;
}

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const external = init.signal;
  let timedOut = false;

  const onExternalAbort = () => controller.abort(external?.reason);
  if (external) {
    if (external.aborted) {
      controller.abort(external.reason);
    } else {
      external.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) {
      throw new AppError('TIMEOUT', 'Kết nối máy chủ quá lâu. Hãy thử lại.');
    }
    throw error;
  } finally {
    globalThis.clearTimeout(timer);
    external?.removeEventListener('abort', onExternalAbort);
  }
}

let redirectingToLogin = false;

export async function call<T>(
  cmd: string,
  args?: Record<string, unknown>,
  options?: CallOptions,
): Promise<T> {
  if (import.meta.env.MODE === 'web') {
    const response = await fetchWithTimeout(
      `/api/desktop/${encodeURIComponent(cmd)}`,
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(args?.req ?? {}),
        signal: options?.signal,
      },
      options?.timeoutMs,
    );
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
