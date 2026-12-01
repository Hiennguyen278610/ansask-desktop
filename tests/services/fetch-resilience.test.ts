import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError, fetchWithTimeout, isAbortError, isRetryableError } from '@/shared/api/client';
import { loadQuestionPages } from '@/services/question/service';
import * as apiClient from '@/shared/api/client';

describe('fetchWithTimeout and error classification', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('throws AppError TIMEOUT when fetch exceeds timeoutMs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      })),
    );

    await expect(fetchWithTimeout('/api/test', {}, 25)).rejects.toMatchObject({
      name: 'AppError',
      code: 'TIMEOUT',
    });
  });

  it('preserves AbortError when cancelled by caller signal instead of timing out', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      })),
    );

    const controller = new AbortController();
    const pending = fetchWithTimeout('/api/test', { signal: controller.signal }, 5_000);
    controller.abort();

    const err = await pending.catch((e) => e);
    expect(isAbortError(err)).toBe(true);
    expect(err).not.toBeInstanceOf(AppError);
  });

  it('classifies retryable vs non-retryable errors accurately', () => {
    expect(isRetryableError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isRetryableError(new AppError('TIMEOUT', 'timeout'))).toBe(true);
    expect(isRetryableError(new AppError('408', 'timeout'))).toBe(true);
    expect(isRetryableError(new AppError('429', 'rate limit'))).toBe(true);
    expect(isRetryableError(new AppError('503', 'unavailable'))).toBe(true);

    expect(isRetryableError(new DOMException('Aborted', 'AbortError'))).toBe(false);
    expect(isRetryableError(new AppError('400', 'bad'))).toBe(false);
    expect(isRetryableError(new AppError('401', 'unauth'))).toBe(false);
    expect(isRetryableError(new AppError('403', 'forbidden'))).toBe(false);
    expect(isRetryableError(new AppError('404', 'not found'))).toBe(false);
    expect(isRetryableError(new AppError('409', 'conflict'))).toBe(false);
    expect(isRetryableError(new AppError('413', 'too large'))).toBe(false);
    expect(isRetryableError(new AppError('VALIDATION', 'invalid'))).toBe(false);
  });
});

describe('loadQuestionPages resilience', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('retries transient timeout/5xx errors on a page and forwards signal', async () => {
    let page2Fails = 0;
    const callSpy = vi.spyOn(apiClient, 'call').mockImplementation(async (_cmd, args) => {
      const req = args?.req as { offset: number };
      if (req.offset === 0) {
        return {
          items: [{ id: '0', content: 'Q1', options: [] }],
          nextOffset: 100,
          revision: 1,
        };
      }
      if (page2Fails++ === 0) {
        throw new AppError('TIMEOUT', 'Kết nối máy chủ quá lâu.');
      }
      return {
        items: [{ id: '100', content: 'Q101', options: [] }],
        nextOffset: null,
        revision: 1,
      };
    });

    const controller = new AbortController();
    const items = await loadQuestionPages('exam-1', false, controller.signal);
    expect(items.map((q) => q.id)).toEqual(['0', '100']);
    expect(callSpy).toHaveBeenCalledTimes(3);
    expect(callSpy.mock.calls[0][2]).toEqual({ signal: controller.signal });
  });

  it('restarts cleanly once when exam revision changes (409) mid-pagination', async () => {
    let revision = 1;
    const callSpy = vi.spyOn(apiClient, 'call').mockImplementation(async (_cmd, args) => {
      const req = args?.req as { offset: number; revision?: number };
      if (req.offset === 0 && revision === 1) {
        revision = 2;
        return { items: [{ id: '1:0', content: 'Old', options: [] }], nextOffset: 100, revision: 1 };
      }
      if (req.revision !== undefined && req.revision !== revision) {
        throw new AppError('409', 'Bộ đề đã được cập nhật.');
      }
      if (req.offset === 0) {
        return { items: [{ id: '2:0', content: 'New 1', options: [] }], nextOffset: 100, revision: 2 };
      }
      return { items: [{ id: '2:100', content: 'New 2', options: [] }], nextOffset: null, revision: 2 };
    });

    const items = await loadQuestionPages('exam-1', true);
    expect(items.map((q) => q.id)).toEqual(['2:0', '2:100']);
    expect(callSpy).toHaveBeenCalledTimes(4);
  });

  it('aborts immediately when signal is aborted before next page', async () => {
    const controller = new AbortController();
    const callSpy = vi.spyOn(apiClient, 'call').mockImplementation(async () => {
      controller.abort();
      return { items: [{ id: '0', content: 'Q1', options: [] }], nextOffset: 100, revision: 1 };
    });

    const err = await loadQuestionPages('exam-1', false, controller.signal).catch((e) => e);
    expect(isAbortError(err)).toBe(true);
    expect(callSpy).toHaveBeenCalledTimes(1);
  });
});
