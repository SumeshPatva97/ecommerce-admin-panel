/**
 * Query keys of the customer screens. Every key starts with `admin`, like `qk` in
 * `lib/apiClient/queryKeys.ts`, so ending a session drops them too.
 */
export const customerKeys = {
  all: () => ['admin', 'customers'] as const,
  lists: () => ['admin', 'customers', 'list'] as const,
  list: (query: object) => ['admin', 'customers', 'list', query] as const,
  detail: (customerId: string) => ['admin', 'customers', 'detail', customerId] as const,
};
