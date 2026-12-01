import { useQuery } from '@tanstack/react-query';
import { statsKeys } from './keys';
import { statsService } from './service';

export const useStatsTotals = () =>
  useQuery({
    queryKey: statsKeys.totals(),
    queryFn: ({ signal }) => statsService.totals(signal),
  });

export const useStatsRecentAttempts = (limit = 10) =>
  useQuery({
    queryKey: statsKeys.recent(limit),
    queryFn: ({ signal }) => statsService.recentAttempts(limit, signal),
  });

export const useStatsAvgBySubject = () =>
  useQuery({
    queryKey: statsKeys.avgBySubject(),
    queryFn: ({ signal }) => statsService.avgBySubject(signal),
  });
