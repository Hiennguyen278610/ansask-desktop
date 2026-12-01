import type { AvgBySubjectItem, RecentAttemptItem, StatsTotals } from '@/domain/types';
import { call } from '@/shared/api/client';

export const statsService = {
  totals: (signal?: AbortSignal) => call<StatsTotals>('stats_totals', undefined, { signal }),
  recentAttempts: (limit: number, signal?: AbortSignal) =>
    call<RecentAttemptItem[]>('stats_recent_attempts', { req: { limit } }, { signal }),
  avgBySubject: (signal?: AbortSignal) =>
    call<AvgBySubjectItem[]>('stats_avg_by_subject', undefined, { signal }),
};
