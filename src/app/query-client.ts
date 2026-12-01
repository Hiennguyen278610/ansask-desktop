import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AppError, isAbortError, isRetryableError } from '@/shared/api/client';

const isWeb = import.meta.env.MODE === 'web';

function toastError(error: Error) {
  if (isAbortError(error)) return;
  if (error instanceof AppError && error.code === '401') return;
  toast.error(error.message || 'Đã xảy ra lỗi.');
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: isWeb ? 30_000 : Infinity,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: isWeb,
      retry: (failureCount, error) => isWeb && failureCount < 2 && isRetryableError(error),
      retryDelay: (attempt) => Math.min(400 * 2 ** attempt, 3_000),
    },
  },
  queryCache: new QueryCache({ onError: toastError }),
  mutationCache: new MutationCache({ onError: toastError }),
});
