/**
 * Query keys of the admin panel (FRONTEND_STRUCTURE.md §9.2). Every key of staff data starts with
 * `admin`, so ending a session drops all of it from the cache in one call (`features/auth/session.ts`).
 */
export const qk = {
  me: () => ['admin', 'me'] as const,
  sessions: () => ['admin', 'me', 'sessions'] as const,
  staff: {
    all: () => ['admin', 'staff'] as const,
    list: (query: object) => ['admin', 'staff', 'list', query] as const,
    detail: (userId: string) => ['admin', 'staff', 'detail', userId] as const,
  },
  roles: {
    all: () => ['admin', 'roles'] as const,
    list: (query: object) => ['admin', 'roles', 'list', query] as const,
    detail: (roleId: string) => ['admin', 'roles', 'detail', roleId] as const,
  },
  permissionCatalogue: () => ['admin', 'permission-catalogue'] as const,
  auditLogs: (query: object) => ['admin', 'audit-logs', query] as const,
};

/** Freshness per kind of data. `/admin/auth/me` follows the API's ≤ 60 s permission cache. */
export const STALE = {
  me: 60_000,
  list: 30_000,
} as const;

/** First element of every key that holds staff data. */
export const PRIVATE_ROOT = 'admin';
