/**
 * Query keys of the admin panel (FRONTEND_STRUCTURE.md §9.2). Every key of staff data starts with
 * `admin`, so ending a session drops all of it from the cache in one call (`features/auth/session.ts`).
 */
export const qk = {
  me: () => ['admin', 'me'] as const,
  sessions: () => ['admin', 'me', 'sessions'] as const,
};

/** Freshness per kind of data. `/admin/auth/me` follows the API's ≤ 60 s permission cache. */
export const STALE = {
  me: 60_000,
  list: 30_000,
} as const;

/** First element of every key that holds staff data. */
export const PRIVATE_ROOT = 'admin';
