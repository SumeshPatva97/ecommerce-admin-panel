import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { STALE } from '@/lib/apiClient';
import { can } from '@/lib/permissions';
import { useSessionStore } from '@/stores/sessionStore';

import { getDashboardSummary, getExportJob, getReport } from './api';
import { REPORTS, requiredPermissions, type ReportDef } from './catalogue';
import { reportKeys } from './keys';
import type { DateWindow, ExportJob, ReportQuery } from './types';

/** The staff member's permission check, for several keys at once. */
export function usePermissionCheck(): (key: string) => boolean {
  const permissions = useSessionStore((state) => state.permissions);
  const isSuperadmin = useSessionStore((state) => state.user?.isSuperadmin === true);
  return (key: string) => can(permissions, isSuperadmin, key);
}

export type ReportAccess = {
  view: boolean;
  exportable: boolean;
  /** Permissions missing for viewing. */
  missing: string[];
};

export function accessOf(def: ReportDef, check: (key: string) => boolean): ReportAccess {
  const missing = requiredPermissions(def, 'view').filter((key) => !check(key));
  return {
    view: missing.length === 0,
    exportable: requiredPermissions(def, 'export').every(check),
    missing,
  };
}

export function useReportAccess(def: ReportDef): ReportAccess {
  return accessOf(def, usePermissionCheck());
}

/** The reports this staff member may open, in catalogue order. */
export function useViewableReports(): ReportDef[] {
  const check = usePermissionCheck();
  return REPORTS.filter((def) => accessOf(def, check).view);
}

export function useReport(reportKey: string, query: ReportQuery) {
  return useQuery({
    queryKey: reportKeys.report(reportKey, query),
    queryFn: ({ signal }) => getReport(reportKey, query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });
}

/** The API caches the summary for 60 s, so asking more often brings nothing new. */
export function useDashboardSummary(range: Partial<DateWindow>) {
  return useQuery({
    queryKey: reportKeys.dashboard(range),
    queryFn: ({ signal }) => getDashboardSummary(range, signal),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

const RUNNING: ReadonlySet<ExportJob['status']> = new Set(['QUEUED', 'PROCESSING']);

/** Polls a queued export every 5 s until it has finished, failed or expired. */
export function useExportJob(exportId: string, enabled: boolean, intervalMs = 5_000) {
  return useQuery({
    queryKey: reportKeys.exportJob(exportId),
    queryFn: ({ signal }) => getExportJob(exportId, signal),
    enabled,
    refetchInterval: (query) =>
      query.state.data !== undefined && RUNNING.has(query.state.data.status) ? intervalMs : false,
  });
}
