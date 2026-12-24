/**
 * Query keys of the order screens. Every key starts with `admin`, like `qk` in
 * `lib/apiClient/queryKeys.ts`, so ending a session drops them too.
 */
export const orderKeys = {
  all: () => ['admin', 'orders'] as const,
  lists: () => ['admin', 'orders', 'list'] as const,
  list: (query: object) => ['admin', 'orders', 'list', query] as const,
  detail: (orderId: string) => ['admin', 'orders', 'detail', orderId] as const,
};
