/**
 * Query keys of the notification screens. Every key starts with `admin`, like `qk` in
 * `lib/apiClient/queryKeys.ts`, so ending a session drops them too.
 */
export const notificationKeys = {
  all: () => ['admin', 'notifications'] as const,
  templates: () => ['admin', 'notifications', 'templates'] as const,
  templateList: (query: object) => ['admin', 'notifications', 'templates', 'list', query] as const,
  /** Every template, one request per 100; the detail page finds its template in it. */
  allTemplates: () => ['admin', 'notifications', 'templates', 'all'] as const,
  logs: () => ['admin', 'notifications', 'logs'] as const,
  logList: (query: object) => ['admin', 'notifications', 'logs', 'list', query] as const,
};
