/**
 * Shapes of `GET /admin/dashboard/summary`, `GET /admin/reports/:reportKey`,
 * `POST /admin/reports/:reportKey/export` and `GET /admin/report-exports/:exportId`
 * (ecommerce-api `modules/dashboard`, `modules/reports`). Money travels as 2-decimal strings.
 */
import type { Money, PageMeta } from '@/types/api';

// Dashboard -----------------------------------------------------------------------------------

export type DateWindow = { from: string; to: string };

export type SalesWidget = {
  grossSales: Money;
  netSales: Money;
  orders: number;
  averageOrderValue: Money;
  previous: DateWindow & { netSales: Money };
  /** "12.40", or null when the previous period had nothing. */
  changePercent: string | null;
};

export type OrdersWidget = {
  count: number;
  previous: DateWindow & { count: number };
  changePercent: string | null;
};

export type TrendPoint = { date: string; netSales: Money; orders: number };
export type TopProduct = { productId: string; name: string; unitsSold: number; revenue: Money };

/**
 * Each widget is present only when the staff member holds its module permission as well as
 * `dashboard.view`; `widgets` lists the ones in this answer.
 */
export type DashboardSummary = {
  range: DateWindow & { timezone: string };
  generatedAt: string;
  cacheTtlSeconds: number;
  widgets: string[];
  sales?: SalesWidget;
  orders?: OrdersWidget;
  averageOrderValue30d?: { value: Money; orders: number };
  ordersByStatus?: Record<string, number>;
  ordersAwaitingAction?: number;
  cancellationRequestsPending?: number;
  pendingRefunds?: number;
  stock?: { lowStockCount: number; outOfStockCount: number };
  pendingReviews?: number;
  paymentSuccessRate?: DateWindow & {
    captured: number;
    failed: number;
    ratePercent: string | null;
  };
  salesTrend?: TrendPoint[];
  topProducts?: TopProduct[];
  failedNotifications?: number;
};

// Reports -------------------------------------------------------------------------------------

export type ColumnType =
  'string' | 'int' | 'money' | 'decimal' | 'percent' | 'date' | 'datetime' | 'boolean';

export type ReportColumn = { key: string; label: string; type: ColumnType };
export type ReportRow = Record<string, unknown>;

/**
 * The common part of every report. Report-specific blocks (`comparison`, `summary`,
 * `reconciliation`, `stateWise`, …) sit next to these keys.
 */
export type ReportData = {
  reportKey: string;
  reportVersion: string;
  title: string;
  filters: Record<string, unknown>;
  columns: ReportColumn[];
  rows: ReportRow[];
  totals: ReportRow | null;
  notices: string[];
  generatedAt: string;
  dataFreshness?: { source: string; asOf: string };
  [extra: string]: unknown;
};

/** Paged lists get the usual page meta; whole reports get a row count. */
export type ReportMeta = PageMeta | { rowCount: number; currency: string };

export type ReportResult = { data: ReportData; meta: ReportMeta | undefined };

/** Query values as the API takes them (see `query.ts`). */
export type ReportQuery = Record<string, string | number | boolean>;

export type ExportFormat = 'csv' | 'xlsx' | 'pdf';

export type QueuedExport = {
  exportId: string;
  status: 'QUEUED';
  reportKey: string;
  format: ExportFormat;
  rowCount: number;
  pollUrl: string;
};

export type ExportOutcome =
  { kind: 'file'; blob: Blob; filename: string } | { kind: 'queued'; job: QueuedExport };

export type ExportStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'EXPIRED';

export type ExportJob = {
  exportId: string;
  reportKey: string;
  status: ExportStatus;
  format: string;
  rowCount: number | null;
  fileSizeBytes: number | null;
  downloadUrl: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};
