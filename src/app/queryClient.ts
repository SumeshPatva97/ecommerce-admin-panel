import { QueryClient } from '@tanstack/react-query';

import { isRetryable } from '@/lib/apiClient';

/**
 * TanStack Query defaults (FRONTEND_STRUCTURE.md §9.2): a failed read is repeated twice, and only
 * when repeating can help (network failure, timeout, 5xx) — never for a 4xx. Mutations are never
 * repeated automatically. Freshness per kind of data is set where the query is defined.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 10 * 60_000,
        retry: (failureCount, error) => failureCount < 2 && isRetryable(error),
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
}
