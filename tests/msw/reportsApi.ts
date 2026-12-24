/**
 * A small in-memory API for the dashboard and report screens. Shapes follow ecommerce-api
 * `modules/dashboard` (dashboard.service.ts) and `modules/reports` (reports.service.ts,
 * reports.routes.ts, reports.*.ts columns): `data` = { reportKey, reportVersion, title, filters,
 * columns, rows, totals, notices, …extras, generatedAt }, `meta` = page meta (lists) or
 * { rowCount, currency }. Export answers 200 with a file or 202 with a queued job; the
 * customer-data reports answer 403 `REAUTH_REQUIRED` until `POST /admin/auth/reauth` gets
 * "right one".
 */
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

import { AppProviders } from '@/app/App';
import type { DashboardSummary, ExportJob, ReportColumn, ReportData } from '@/features/reports';
import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { DashboardHome } from '@/routes/pages/reports/DashboardHome';
import { ReportExportPage } from '@/routes/pages/reports/ReportExportPage';
import { ReportPage } from '@/routes/pages/reports/ReportPage';
import { ReportsIndexPage } from '@/routes/pages/reports/ReportsIndexPage';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';

export const EXPORT_ID = '70000000-0000-4000-8000-000000000001';
const GENERATED_AT = '2026-12-24T06:30:00.000Z';

// Dashboard -----------------------------------------------------------------------------------

export const fullSummary: DashboardSummary = {
  range: { from: '2026-12-24', to: '2026-12-24', timezone: 'Asia/Kolkata' },
  generatedAt: GENERATED_AT,
  cacheTtlSeconds: 60,
  widgets: [
    'sales',
    'orders',
    'averageOrderValue30d',
    'ordersByStatus',
    'ordersAwaitingAction',
    'cancellationRequestsPending',
    'pendingRefunds',
    'stock',
    'pendingReviews',
    'paymentSuccessRate',
    'salesTrend',
    'topProducts',
    'failedNotifications',
  ],
  sales: {
    grossSales: '184250.00',
    netSales: '176400.50',
    orders: 61,
    averageOrderValue: '3020.49',
    previous: { from: '2026-12-17', to: '2026-12-17', netSales: '157000.00' },
    changePercent: '12.36',
  },
  orders: {
    count: 61,
    previous: { from: '2026-12-23', to: '2026-12-23', count: 64 },
    changePercent: '-4.69',
  },
  averageOrderValue30d: { value: '2890.10', orders: 1404 },
  ordersByStatus: { SHIPPED: 21, CONFIRMED: 18, CANCELLATION_REQUESTED: 2, PACKED: 5 },
  ordersAwaitingAction: 32,
  cancellationRequestsPending: 2,
  pendingRefunds: 3,
  stock: { lowStockCount: 14, outOfStockCount: 4 },
  pendingReviews: 7,
  paymentSuccessRate: {
    from: '2026-12-18',
    to: '2026-12-24',
    captured: 380,
    failed: 20,
    ratePercent: '95.00',
  },
  salesTrend: [
    { date: '2026-12-22', netSales: '120000.00', orders: 40 },
    { date: '2026-12-23', netSales: '190000.00', orders: 64 },
    { date: '2026-12-24', netSales: '176400.50', orders: 61 },
  ],
  topProducts: [
    {
      productId: '30000000-0000-4000-8000-000000000001',
      name: 'Meera Kundan Jhumka',
      unitsSold: 23,
      revenue: '33155.00',
    },
    {
      productId: '30000000-0000-4000-8000-000000000002',
      name: 'Silk Saree Teal',
      unitsSold: 9,
      revenue: '62991.00',
    },
  ],
  failedNotifications: 1,
};

/** What a staff member with `dashboard.view` + `orders.view` only gets. */
export const ordersOnlySummary: DashboardSummary = {
  range: fullSummary.range,
  generatedAt: GENERATED_AT,
  cacheTtlSeconds: 60,
  widgets: ['orders', 'ordersByStatus', 'ordersAwaitingAction', 'cancellationRequestsPending'],
  orders: fullSummary.orders,
  ordersByStatus: fullSummary.ordersByStatus,
  ordersAwaitingAction: 32,
  cancellationRequestsPending: 2,
};

// Reports -------------------------------------------------------------------------------------

const col = (key: string, label: string, type: ReportColumn['type']): ReportColumn => ({
  key,
  label,
  type,
});

const SALES_COLUMNS = [
  col('bucket', 'Period', 'string'),
  col('isPartial', 'Partial period', 'boolean'),
  col('orders', 'Orders', 'int'),
  col('grossSales', 'Gross sales', 'money'),
  col('netSales', 'Net sales', 'money'),
  col('orderValue', 'Order value', 'money'),
  col('refunds', 'Refunds', 'money'),
  col('netRevenue', 'Net revenue', 'money'),
];

const ORDER_COLUMNS = [
  col('orderNumber', 'Order number', 'string'),
  col('placedAt', 'Placed at', 'datetime'),
  col('status', 'Status', 'string'),
  col('paymentMethod', 'Payment method', 'string'),
  col('customerName', 'Customer', 'string'),
  col('customerEmail', 'Customer email', 'string'),
  col('grandTotal', 'Grand total', 'money'),
];

type BaseData = Pick<
  ReportData,
  'reportKey' | 'reportVersion' | 'title' | 'filters' | 'columns' | 'notices' | 'generatedAt'
> & { dataFreshness: { source: string; asOf: string } };

function base(
  reportKey: string,
  title: string,
  filters: Record<string, unknown>,
  columns: ReportColumn[],
): BaseData {
  return {
    reportKey,
    reportVersion: '1.0',
    title,
    filters: { ...filters, timezone: 'Asia/Kolkata' },
    columns,
    notices: [],
    generatedAt: GENERATED_AT,
    dataFreshness: { source: 'live', asOf: GENERATED_AT },
  };
}

/** The query string as the API's filter echo (dates and the other filters, no page). */
function echoOf(url: URL): Record<string, unknown> {
  const echo: Record<string, unknown> = {};
  for (const [key, value] of url.searchParams) {
    if (key === 'page' || key === 'limit') continue;
    echo[key] = value === 'true' ? true : value === 'false' ? false : value;
  }
  if (typeof echo.period === 'string') {
    const [y, m] = echo.period.split('-').map(Number) as [number, number];
    echo.from = `${echo.period}-01`;
    echo.to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  }
  return echo;
}

export const ORDER_COUNT = 27;

function salesReport(url: URL) {
  const echo = echoOf(url);
  const data: ReportData = {
    ...base('sales', 'Sales summary', echo, SALES_COLUMNS),
    rows: [
      {
        bucket: '2026-12-01',
        isPartial: false,
        orders: 40,
        grossSales: '120000.00',
        netSales: '110000.00',
        orderValue: '118000.00',
        refunds: '2000.00',
        netRevenue: '116000.00',
      },
      {
        bucket: '2026-12-02',
        isPartial: false,
        orders: 12,
        grossSales: '30000.00',
        netSales: '28500.50',
        orderValue: '29900.00',
        refunds: '0.00',
        netRevenue: '29900.00',
      },
    ],
    totals: {
      bucket: null,
      isPartial: null,
      orders: 52,
      grossSales: '150000.00',
      netSales: '138500.50',
      orderValue: '147900.00',
      refunds: '2000.00',
      netRevenue: '145900.00',
    },
    groupBy: url.searchParams.get('groupBy') ?? 'day',
    basis: 'transaction',
  };
  if (url.searchParams.get('compare') === 'previous_period') {
    data.comparison = {
      compare: 'previous_period',
      from: '2026-11-01',
      to: '2026-11-30',
      totals: { orders: 40, orderValue: '100000.00', netSales: '95000.00', netRevenue: '98000.00' },
      changePercent: { orders: '30.00', orderValue: '47.90', netSales: '45.79', netRevenue: null },
    };
  }
  return { data, meta: { rowCount: 2, currency: 'INR' } };
}

function ordersReport(url: URL) {
  const page = Number(url.searchParams.get('page') ?? '1');
  const all = Array.from({ length: ORDER_COUNT }, (_, i) => ({
    orderNumber: `ORD-261224-${String(i + 1).padStart(5, '0')}`,
    placedAt: '2026-12-24T05:00:00.000Z',
    status: i === 0 ? 'CONFIRMED' : 'DELIVERED',
    paymentMethod: 'ONLINE',
    // Masked by the API for a viewer without customers.view.
    customerName: 'M*** I***',
    customerEmail: 'm***@example.com',
    grandTotal: '2499.00',
  }));
  const rows = all.slice((page - 1) * 25, page * 25);
  return {
    data: {
      ...base('orders', 'Order register', echoOf(url), ORDER_COLUMNS),
      rows,
      totals: { orderNumber: null, grandTotal: '67473.00' },
    },
    meta: pageMeta(page, 25, ORDER_COUNT),
  };
}

function topCustomersReport(url: URL) {
  const columns = [
    col('rank', 'Rank', 'int'),
    col('customerId', 'Customer ID', 'string'),
    col('customerName', 'Customer', 'string'),
    col('orders', 'Orders', 'int'),
    col('netRevenue', 'Net revenue', 'money'),
  ];
  return {
    data: {
      ...base('top-customers', 'Top customers', echoOf(url), columns),
      rows: [
        {
          rank: 1,
          customerId: '50000000-0000-4000-8000-000000000001',
          customerName: 'Meera Iyer',
          orders: 6,
          netRevenue: '18450.00',
        },
      ],
      totals: null,
      metric: 'revenue',
      limit: 50,
    },
    meta: { rowCount: 1, currency: 'INR' },
  };
}

function gstSummaryReport(url: URL) {
  const columns = [
    col('section', 'Section', 'string'),
    col('supplyType', 'Supply type', 'string'),
    col('documents', 'Documents', 'int'),
    col('taxableValue', 'Taxable value', 'money'),
    col('totalTax', 'Total tax', 'money'),
  ];
  return {
    data: {
      ...base('gst-summary', 'GST summary', echoOf(url), columns),
      rows: [
        {
          section: 'CREDIT_NOTES',
          supplyType: 'INTRA_STATE',
          documents: 1,
          taxableValue: '-1000.00',
          totalTax: '-30.00',
        },
        {
          section: 'NET',
          supplyType: 'INTER_STATE',
          documents: 12,
          taxableValue: '50000.00',
          totalTax: '1500.00',
        },
      ],
      totals: {
        section: 'NET',
        supplyType: 'ALL',
        documents: null,
        taxableValue: '49000.00',
        totalTax: '1470.00',
      },
      notices: ['GST report columns are illustrative pending CA review.'],
      reconciliation: { matches: true, invoiceRecords: {} },
      stateWise: [{ posState: '29', taxableValue: '50000.00', igst: '1500.00' }],
      documentSeries: [
        {
          documentType: 'TAX_INVOICE',
          firstNumber: 'INV/2627/000001',
          lastNumber: 'INV/2627/000012',
          count: 12,
        },
      ],
    },
    meta: { rowCount: 2, currency: 'INR' },
  };
}

function lowStockReport(url: URL) {
  const columns = [
    col('sku', 'SKU', 'string'),
    col('productName', 'Product', 'string'),
    col('available', 'Available', 'int'),
    col('effectiveThreshold', 'Low-stock level', 'int'),
  ];
  return {
    data: {
      ...base('low-stock', 'Low stock', echoOf(url), columns),
      filters: { ...echoOf(url), timezone: 'Asia/Kolkata' },
      rows: [
        {
          sku: 'JH-001-GLD',
          productName: 'Meera Kundan Jhumka',
          available: 2,
          effectiveThreshold: 5,
        },
      ],
      totals: null,
      globalThreshold: 5,
    },
    meta: pageMeta(1, 25, 1),
  };
}

function paymentsReport(url: URL) {
  const columns = [
    col('paymentId', 'Payment ID', 'string'),
    col('orderNumber', 'Order number', 'string'),
    col('providerPaymentId', 'Provider payment ID', 'string'),
    col('status', 'Status', 'string'),
    col('amount', 'Amount', 'money'),
  ];
  return {
    data: {
      ...base('payments', 'Payments', echoOf(url), columns),
      rows: [
        {
          paymentId: '60000000-0000-4000-8000-000000000001',
          orderNumber: 'ORD-261224-00001',
          providerPaymentId: '********Ab12Cd',
          status: 'PARTIALLY_REFUNDED',
          amount: '2499.00',
        },
      ],
      totals: { amount: '2499.00' },
      summary: {
        byStatus: [{ status: 'CAPTURED', count: 1, amount: '2499.00' }],
        successRate: '100.00',
      },
    },
    meta: pageMeta(1, 25, 1),
  };
}

const REPORTS: Record<string, (url: URL) => { data: ReportData; meta: unknown }> = {
  sales: salesReport,
  orders: ordersReport,
  'top-customers': topCustomersReport,
  'gst-summary': gstSummaryReport,
  'low-stock': lowStockReport,
  payments: paymentsReport,
};

type Options = {
  summary?: DashboardSummary;
  /** Dashboard answers with this status (error envelope) instead. */
  summaryStatus?: number;
  /** The export status page answers these one after the other (the last one repeats). */
  jobStates?: ExportJob['status'][];
};

export const jobOf = (status: ExportJob['status']): ExportJob => ({
  exportId: EXPORT_ID,
  reportKey: 'orders',
  status,
  format: 'xlsx',
  rowCount: 48211,
  fileSizeBytes: null,
  downloadUrl: null,
  expiresAt: null,
  createdAt: '2026-12-24T06:31:00.000Z',
  updatedAt: '2026-12-24T06:32:00.000Z',
});

export function reportsApi(options: Options = {}) {
  let reauthenticated = false;
  const states = [...(options.jobStates ?? ['QUEUED'])];
  server.use(
    http.get(`${API}/admin/dashboard/summary`, ({ request }) => {
      seen(request);
      if (options.summaryStatus !== undefined) {
        return HttpResponse.json(errorEnvelope('INTERNAL_ERROR', 'Something went wrong.'), {
          status: options.summaryStatus,
        });
      }
      return HttpResponse.json(envelope(options.summary ?? fullSummary));
    }),
    http.get(`${API}/admin/reports/:reportKey`, ({ request, params }) => {
      const url = seen(request);
      const build = REPORTS[String(params.reportKey)];
      if (build === undefined) {
        return HttpResponse.json(errorEnvelope('NOT_FOUND', 'Report not found.'), { status: 404 });
      }
      const { data, meta } = build(url);
      return HttpResponse.json(envelope(data, meta));
    }),
    http.post(`${API}/admin/reports/:reportKey/export`, async ({ request, params }) => {
      const body = (await record(request)) as { format: string };
      const key = String(params.reportKey);
      if (key === 'top-customers' && !reauthenticated) {
        return HttpResponse.json(
          errorEnvelope('REAUTH_REQUIRED', 'Please confirm your password.'),
          {
            status: 403,
          },
        );
      }
      if (body.format === 'pdf') {
        return HttpResponse.json(
          errorEnvelope('VALIDATION_ERROR', 'Too many rows for this export.', [
            {
              code: 'EXPORT_TOO_LARGE',
              message: 'PDF exports are limited to 5000 rows; use CSV or XLSX.',
            },
          ]),
          { status: 422 },
        );
      }
      if (key === 'orders' && body.format === 'xlsx') {
        return HttpResponse.json(
          envelope({
            exportId: EXPORT_ID,
            status: 'QUEUED',
            reportKey: 'orders',
            format: 'xlsx',
            rowCount: 48211,
            pollUrl: `/api/v1/admin/report-exports/${EXPORT_ID}`,
          }),
          { status: 202 },
        );
      }
      return new HttpResponse('Report,Sales summary\nOrders,52\n', {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${key}.csv"`,
          'X-Row-Count': '2',
        },
      });
    }),
    http.post(`${API}/admin/auth/reauth`, async ({ request }) => {
      const body = (await record(request)) as { password?: string };
      if (body.password !== 'right one') {
        return HttpResponse.json(errorEnvelope('INVALID_CREDENTIALS', 'Password is incorrect.'), {
          status: 401,
        });
      }
      reauthenticated = true;
      return HttpResponse.json(envelope({ reauthenticated: true }));
    }),
    // The category and brand filters of the product and stock reports.
    http.get(`${API}/admin/categories`, ({ request }) => {
      seen(request);
      return HttpResponse.json(envelope([]));
    }),
    http.get(`${API}/admin/brands`, ({ request }) => {
      seen(request);
      return HttpResponse.json(envelope([], pageMeta(1, 100, 0)));
    }),
    http.get(`${API}/admin/report-exports/:exportId`, ({ request, params }) => {
      seen(request);
      if (params.exportId !== EXPORT_ID) {
        return HttpResponse.json(errorEnvelope('NOT_FOUND', 'Export not found.'), { status: 404 });
      }
      const status = states.length > 1 ? (states.shift() ?? 'QUEUED') : (states[0] ?? 'QUEUED');
      return HttpResponse.json(envelope(jobOf(status)));
    }),
  );
}

/**
 * The report pages and the dashboard are not in the app's route tree yet, so tests mount them
 * in a small tree of their own, behind the same guards and inside the application's providers.
 */
export function renderReportPages(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const routes: RouteObject[] = [
    { path: 'login', element: createElement('h1', null, 'Sign in') },
    {
      Component: RequireStaffAuth,
      children: [
        {
          element: createElement(RequirePermission, { perm: 'dashboard.view' }),
          children: [{ index: true, Component: DashboardHome }],
        },
        {
          element: createElement(RequirePermission, { perm: 'reports.view' }),
          children: [
            { path: 'reports', Component: ReportsIndexPage },
            { path: 'reports/:reportKey', Component: ReportPage },
          ],
        },
        {
          element: createElement(RequirePermission, { perm: 'reports.export' }),
          children: [{ path: 'reports/exports/:exportId', Component: ReportExportPage }],
        },
        { path: '*', element: createElement('h1', null, 'Elsewhere') },
      ],
    },
  ];
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const view = render(
    createElement(AppProviders, {
      queryClient,
      children: createElement(RouterProvider, { router }),
    }),
  );
  const location = (): string => `${router.state.location.pathname}${router.state.location.search}`;
  return { ...view, router, location, user: userEvent.setup() };
}
