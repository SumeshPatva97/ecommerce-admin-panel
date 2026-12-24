/**
 * Query keys of the review screens. Every key starts with `admin`, like `qk` in
 * `lib/apiClient/queryKeys.ts`, so ending a session drops them too.
 */
export const reviewKeys = {
  all: () => ['admin', 'reviews'] as const,
  lists: () => ['admin', 'reviews', 'list'] as const,
  list: (query: object) => ['admin', 'reviews', 'list', query] as const,
};
