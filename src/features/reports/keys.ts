/**
 * Query keys of the dashboard and the reports. Every key starts with `admin`, like `qk` in
 * `lib/apiClient/queryKeys.ts`, so ending a session drops them too.
 */
export const reportKeys = {
  all: () => ['admin', 'reports'] as const,
  dashboard: (range: object) => ['admin', 'reports', 'dashboard', range] as const,
  report: (reportKey: string, query: object) =>
    ['admin', 'reports', 'run', reportKey, query] as const,
  exportJob: (exportId: string) => ['admin', 'reports', 'export', exportId] as const,
};
