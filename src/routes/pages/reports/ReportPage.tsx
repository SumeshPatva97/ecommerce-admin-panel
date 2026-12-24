import { Link, useParams, useSearchParams } from 'react-router';

import { PageHeader } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { buttonClasses } from '@/components/ui/Button';
import { PageTitle } from '@/components/ui/PageTitle';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  filterSummary,
  findReport,
  formatCount,
  istToday,
  PrintStyles,
  readReportQuery,
  ReportActions,
  ReportChart,
  ReportExtras,
  ReportFilters,
  ReportTable,
  useReport,
  useReportAccess,
  valuesToParams,
  type DateWindow,
  type ReportDef,
  type ReportMeta,
} from '@/features/reports';
import { LargerScreenNotice } from '@/features/staff';
import { isApiError } from '@/lib/apiClient';
import { formatDateTime } from '@/lib/dates';
import { toProblem } from '@/lib/forms';

import { NotFoundPage } from '../ErrorPages';

/**
 * `/reports/:reportKey` (ADMIN_SITEMAP A-30) — filters → chart → table, with print and export.
 * Unknown keys show "Page not found"; a report whose domain permission is missing says which
 * permission is needed (the API would answer 403 anyway).
 */
export function ReportPage() {
  const { reportKey = '' } = useParams();
  const def = findReport(reportKey);
  if (def === undefined) return <NotFoundPage />;
  return <ReportAccessGate key={def.key} def={def} />;
}

function ReportAccessGate({ def }: { def: ReportDef }) {
  const access = useReportAccess(def);
  if (!access.view) {
    return (
      <div className="max-w-xl py-10">
        <PageTitle title="No access" />
        <h1 className="text-3xl">You do not have access to this report</h1>
        <p className="mt-3 text-sm text-ink-600">
          {def.title} also needs: {access.missing.join(', ')}. Ask a Superadmin if you need it for
          your work.
        </p>
        <Link to="/reports" className={buttonClasses({ variant: 'secondary', className: 'mt-6' })}>
          Back to reports
        </Link>
      </div>
    );
  }
  return <ReportScreen def={def} canExport={access.exportable} />;
}

const rowsText = (n: number) => `${formatCount(n)} ${n === 1 ? 'row' : 'rows'}`;

function countOf(meta: ReportMeta | undefined, fallback: number): number {
  if (meta === undefined) return fallback;
  return 'totalItems' in meta ? meta.totalItems : meta.rowCount;
}

function ReportScreen({ def, canExport }: { def: ReportDef; canExport: boolean }) {
  const [params, setParams] = useSearchParams();
  const { query, page, values } = readReportQuery(def, params, istToday());
  const fullQuery = page > 1 ? { ...query, page } : query;
  const report = useReport(def.key, fullQuery);
  const basePath = `/reports/${def.key}`;

  const hrefFor = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('page');
    else next.set('page', String(n));
    const text = next.toString();
    return text === '' ? basePath : `${basePath}?${text}`;
  };

  const data = report.data?.data;
  const meta = report.data?.meta;
  const echo = data?.filters ?? {};
  const range: DateWindow | null =
    typeof echo.from === 'string' && typeof echo.to === 'string'
      ? { from: echo.from, to: echo.to }
      : null;
  const totalPages = meta !== undefined && 'totalPages' in meta ? meta.totalPages : 1;
  const failure = report.error;
  const refusedInput = isApiError(failure) && (failure.status === 422 || failure.status === 403);

  return (
    <>
      <PrintStyles />
      <PageHeader title={def.title} back={{ to: '/reports', label: 'Reports' }} />
      <LargerScreenNotice />
      <ReportFilters
        key={params.toString()}
        def={def}
        values={values}
        onApply={(next) => setParams(valuesToParams(def, next))}
        onReset={() => setParams(new URLSearchParams())}
      />

      {report.isPending ? (
        <Skeleton className="h-64" />
      ) : report.isError && refusedInput ? (
        <FormAlert problem={toProblem(failure)} />
      ) : report.isError ? (
        <ErrorState error={failure} onRetry={() => void report.refetch()} />
      ) : data !== undefined ? (
        <>
          <ReportActions def={def} query={query} range={range} canExport={canExport} />
          <section id="report-print" aria-label="Report results" className="space-y-4">
            <h2 className="hidden text-2xl print:block">{data.title}</h2>
            <div className="text-sm text-ink-600">
              <p>{filterSummary(def, echo)}</p>
              <p aria-live="polite">
                {rowsText(countOf(meta, data.rows.length))} · worked out{' '}
                {formatDateTime(data.generatedAt)} India time
                {report.isFetching && <span className="print:hidden"> · updating…</span>}
              </p>
            </div>
            {data.notices.length > 0 && (
              <ul
                aria-label="Notes"
                className="list-disc space-y-1 border border-line-200 bg-ivory-50 p-4 pl-8 text-sm"
              >
                {data.notices.map((notice) => (
                  <li key={notice}>{notice}</li>
                ))}
              </ul>
            )}
            <ReportChart def={def} data={data} />
            <ReportExtras def={def} data={data} />
            {data.rows.length === 0 ? (
              <EmptyState title="Nothing for these filters">
                Try a longer period or fewer filters.
              </EmptyState>
            ) : (
              <ReportTable
                label={data.title}
                columns={data.columns}
                rows={data.rows}
                totals={data.totals}
              />
            )}
            {totalPages > 1 && (
              <>
                <p className="hidden text-xs print:block">
                  Page {page} of {totalPages}. Export for every row.
                </p>
                <div className="print:hidden">
                  <Pagination page={page} totalPages={totalPages} hrefFor={hrefFor} />
                </div>
              </>
            )}
          </section>
        </>
      ) : null}
    </>
  );
}
