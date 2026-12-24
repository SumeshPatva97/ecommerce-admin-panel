import { useSearchParams } from 'react-router';

import { ErrorState } from '@/components/feedback/ErrorState';
import { Button } from '@/components/ui/Button';
import { PageTitle } from '@/components/ui/PageTitle';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  DashboardPeriod,
  DashboardWidgets,
  rangeText,
  readDashboardRange,
  useDashboardSummary,
} from '@/features/reports';
import { formatDateTime } from '@/lib/dates';
import { usePermission } from '@/lib/permissions';
import { useSessionStore } from '@/stores/sessionStore';

/**
 * The dashboard at `/` for staff with `dashboard.view` (ADMIN_SITEMAP A-04). The period is in
 * the address (`?from=…&to=…`, none = today, India time). The API leaves out every widget whose
 * module the staff member may not view, so each role sees only its own figures. Tuned for
 * phones (D-27): widgets stack.
 */
export function DashboardHome() {
  const firstName = useSessionStore((state) => state.user?.firstName ?? '');
  const canReports = usePermission('reports.view');
  const [params, setParams] = useSearchParams();
  const range = readDashboardRange(params);
  const summary = useDashboardSummary(range);

  return (
    <>
      <PageTitle title="Dashboard" />
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl">Welcome, {firstName}</h1>
          {summary.data !== undefined && (
            <p className="mt-1 text-sm text-ink-600" aria-live="polite">
              {rangeText(summary.data.range)} · India time · updated{' '}
              {formatDateTime(summary.data.generatedAt)}
            </p>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          disabled={summary.isFetching}
          onClick={() => void summary.refetch()}
        >
          {summary.isFetching ? 'Refreshing…' : 'Refresh'}
        </Button>
      </div>
      <DashboardPeriod
        key={`${range.from ?? ''}_${range.to ?? ''}`}
        range={range}
        onChange={(next) => {
          const search = new URLSearchParams();
          if (next.from !== undefined && next.to !== undefined) {
            search.set('from', next.from);
            search.set('to', next.to);
          }
          setParams(search);
        }}
      />
      {summary.isPending ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : summary.isError ? (
        <ErrorState
          title="We could not load the dashboard."
          error={summary.error}
          onRetry={() => void summary.refetch()}
        />
      ) : (
        <DashboardWidgets summary={summary.data} canReports={canReports} />
      )}
    </>
  );
}
