/**
 * `GET /admin/dashboard/summary`, `GET /admin/reports/:reportKey`,
 * `POST /admin/reports/:reportKey/export` and `GET /admin/report-exports/:exportId`
 * (ecommerce-api `dashboard.routes.ts`, `reports.routes.ts`).
 *
 * An export answers 200 with the file (≤ 10 000 rows; PDF ≤ 2 000) or 202 with a queued job.
 * Only the two customer-data reports ask for re-authentication; pages still send every export
 * through `withReauth`.
 */
import { api, apiDownload, ApiError } from '@/lib/apiClient';

import type {
  DashboardSummary,
  DateWindow,
  ExportFormat,
  ExportJob,
  ExportOutcome,
  QueuedExport,
  ReportData,
  ReportMeta,
  ReportQuery,
  ReportResult,
} from './types';

/** No dates = today (India time). */
export async function getDashboardSummary(
  range: Partial<DateWindow>,
  signal?: AbortSignal,
): Promise<DashboardSummary> {
  return (await api.get<DashboardSummary>('/admin/dashboard/summary', { params: range, signal }))
    .data;
}

export async function getReport(
  reportKey: string,
  query: ReportQuery,
  signal?: AbortSignal,
): Promise<ReportResult> {
  const result = await api.get<ReportData, ReportMeta>(
    `/admin/reports/${encodeURIComponent(reportKey)}`,
    { params: query, signal },
  );
  return { data: result.data, meta: result.meta };
}

export type ExportBody = { format: ExportFormat; filters: ReportQuery };

const isQueued = (value: unknown): value is { data: QueuedExport } => {
  if (typeof value !== 'object' || value === null) return false;
  const data = (value as { data?: unknown }).data;
  return (
    typeof data === 'object' &&
    data !== null &&
    typeof (data as { exportId?: unknown }).exportId === 'string'
  );
};

/** The file name the API gives the file: `<report>_<from>_<to>.<ext>` or `<report>_<day>.<ext>`. */
export function exportFilename(
  reportKey: string,
  range: DateWindow | null,
  format: ExportFormat,
  today: string,
): string {
  const suffix = range === null ? today : `${range.from}_${range.to}`;
  return `${reportKey}_${suffix}.${format}`;
}

export async function exportReport(
  reportKey: string,
  body: ExportBody,
  filename: string,
): Promise<ExportOutcome> {
  const blob = await apiDownload(`/admin/reports/${encodeURIComponent(reportKey)}/export`, {
    method: 'POST',
    body,
    timeoutMs: 120_000,
  });
  // A queued export answers 202 with the usual JSON envelope instead of a file.
  if (blob.type.includes('json')) {
    const parsed: unknown = JSON.parse(await blob.text());
    if (isQueued(parsed)) return { kind: 'queued', job: parsed.data };
    throw new ApiError({
      status: 200,
      code: 'BAD_RESPONSE',
      message: 'The export answer could not be read.',
    });
  }
  return { kind: 'file', blob, filename };
}

/** Own exports only (a Superadmin sees any); 404 otherwise. */
export async function getExportJob(exportId: string, signal?: AbortSignal): Promise<ExportJob> {
  return (
    await api.get<ExportJob>(`/admin/report-exports/${encodeURIComponent(exportId)}`, { signal })
  ).data;
}
