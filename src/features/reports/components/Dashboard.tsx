import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';

import { Card } from '@/components/admin/Layout';
import { Button, buttonClasses } from '@/components/ui/Button';
import { ORDER_STATUS_LABELS, type OrderStatus } from '@/features/orders';

import { words } from '../catalogue';
import { formatAmount, formatChange, formatCount, formatDay } from '../format';
import { DASHBOARD_MAX_DAYS, presetRange, PRESETS, rangeText } from '../dashboardRange';
import { daysBetween, isRealDate, istToday } from '../query';
import type { DashboardSummary, DateWindow } from '../types';
import { BarList, ColumnChart } from './Charts';
import { inputClass } from './ReportFilters';

/** Period buttons and a custom range; the choice goes into the address. */
export function DashboardPeriod({
  range,
  onChange,
}: {
  range: Partial<DateWindow>;
  onChange: (range: Partial<DateWindow>) => void;
}) {
  const today = istToday();
  const current: DateWindow = { from: range.from ?? today, to: range.to ?? today };
  const active = PRESETS.find((p) => {
    const r = presetRange(p.id, today);
    return r.from === current.from && r.to === current.to;
  });
  const [from, setFrom] = useState(current.from);
  const [to, setTo] = useState(current.to);
  const [problem, setProblem] = useState<string | null>(null);

  const apply = (event: FormEvent) => {
    event.preventDefault();
    if (!isRealDate(from) || !isRealDate(to)) return setProblem('Pick both dates.');
    if (to < from) return setProblem('The end date must be on or after the start date.');
    if (daysBetween(from, to) > DASHBOARD_MAX_DAYS) {
      return setProblem(`Pick at most ${DASHBOARD_MAX_DAYS} days.`);
    }
    setProblem(null);
    onChange({ from, to });
  };

  return (
    <div className="mb-6 space-y-3">
      <div role="group" aria-label="Period" className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <Button
            key={preset.id}
            size="sm"
            variant={active?.id === preset.id ? 'primary' : 'secondary'}
            aria-pressed={active?.id === preset.id}
            onClick={() => {
              const next = presetRange(preset.id, today);
              setFrom(next.from);
              setTo(next.to);
              setProblem(null);
              onChange(preset.id === 'today' ? {} : next);
            }}
          >
            {preset.label}
          </Button>
        ))}
      </div>
      <form
        onSubmit={apply}
        aria-label="Custom period"
        className="flex flex-wrap items-end gap-3"
        noValidate
      >
        <div className="flex flex-col gap-1 text-sm">
          <label htmlFor="dashboard-from">From</label>
          <input
            id="dashboard-from"
            type="date"
            value={from}
            max={today}
            onChange={(event) => setFrom(event.target.value)}
            className={inputClass}
          />
        </div>
        <div className="flex flex-col gap-1 text-sm">
          <label htmlFor="dashboard-to">To</label>
          <input
            id="dashboard-to"
            type="date"
            value={to}
            max={today}
            onChange={(event) => setTo(event.target.value)}
            className={inputClass}
          />
        </div>
        <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          Show
        </button>
        {problem !== null && (
          <p role="alert" className="basis-full text-sm text-danger-600">
            {problem}
          </p>
        )}
      </form>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: ReactNode }) {
  return (
    <div className="border border-line-200 bg-white p-4">
      <dt className="text-xs font-medium uppercase tracking-label text-ink-600">{label}</dt>
      <dd className="mt-1 text-2xl tabular-nums text-ink-900">{value}</dd>
      {note !== undefined && <dd className="mt-1 text-xs text-ink-600">{note}</dd>}
    </div>
  );
}

const changeNote = (change: string | null, previous: DateWindow): string =>
  `${change === null ? 'No earlier figure' : formatChange(change)} vs ${rangeText(previous)}`;

const STATUS_ORDER = Object.keys(ORDER_STATUS_LABELS) as OrderStatus[];
const statusLabel = (status: string): string =>
  (ORDER_STATUS_LABELS as Record<string, string>)[status] ?? words(status);

type Attention = { label: string; count: number; to: string };

/**
 * The widgets the API sent. A widget the staff member may not see is left out by the API, never
 * sent as zero, so a missing widget simply does not show.
 */
export function DashboardWidgets({
  summary,
  canReports,
}: {
  summary: DashboardSummary;
  canReports: boolean;
}) {
  const stats: ReactNode[] = [];
  if (summary.sales !== undefined) {
    const s = summary.sales;
    stats.push(
      <Stat
        key="net"
        label="Net sales"
        value={formatAmount(s.netSales)}
        note={changeNote(s.changePercent, s.previous)}
      />,
      <Stat key="gross" label="Gross sales" value={formatAmount(s.grossSales)} />,
      <Stat key="aov" label="Average order value" value={formatAmount(s.averageOrderValue)} />,
    );
  }
  if (summary.orders !== undefined) {
    stats.push(
      <Stat
        key="orders"
        label="Orders"
        value={formatCount(summary.orders.count)}
        note={changeNote(summary.orders.changePercent, summary.orders.previous)}
      />,
    );
  }
  if (summary.averageOrderValue30d !== undefined) {
    stats.push(
      <Stat
        key="aov30"
        label="Average order value, 30 days"
        value={formatAmount(summary.averageOrderValue30d.value)}
        note={`${formatCount(summary.averageOrderValue30d.orders)} orders`}
      />,
    );
  }
  if (summary.paymentSuccessRate !== undefined) {
    const p = summary.paymentSuccessRate;
    stats.push(
      <Stat
        key="payments"
        label="Payment success, 7 days"
        value={p.ratePercent === null ? '—' : `${p.ratePercent}%`}
        note={`${formatCount(p.captured)} paid · ${formatCount(p.failed)} failed`}
      />,
    );
  }

  const attention: Attention[] = [];
  if (summary.ordersAwaitingAction !== undefined) {
    attention.push({
      label: 'Orders to process (confirmed, processing or packed)',
      count: summary.ordersAwaitingAction,
      to: '/orders?status=CONFIRMED',
    });
  }
  if (summary.cancellationRequestsPending !== undefined) {
    attention.push({
      label: 'Cancellation requests',
      count: summary.cancellationRequestsPending,
      to: '/orders?status=CANCELLATION_REQUESTED',
    });
  }
  if (summary.pendingRefunds !== undefined) {
    attention.push({
      label: 'Refunds to approve',
      count: summary.pendingRefunds,
      to: '/refunds?status=REQUESTED',
    });
  }
  if (summary.stock !== undefined) {
    attention.push(
      {
        label: 'Low-stock variants',
        count: summary.stock.lowStockCount,
        to: '/inventory/low-stock',
      },
      {
        label: 'Out-of-stock variants',
        count: summary.stock.outOfStockCount,
        to: '/inventory/low-stock',
      },
    );
  }
  if (summary.pendingReviews !== undefined) {
    attention.push({ label: 'Reviews to moderate', count: summary.pendingReviews, to: '/reviews' });
  }
  if (summary.failedNotifications !== undefined) {
    attention.push({
      label: 'Failed notifications, last 24 hours',
      count: summary.failedNotifications,
      to: '/notifications/logs',
    });
  }

  const byStatus = summary.ordersByStatus;
  const statusBars =
    byStatus === undefined
      ? []
      : Object.entries(byStatus)
          .sort(
            ([a], [b]) =>
              STATUS_ORDER.indexOf(a as OrderStatus) - STATUS_ORDER.indexOf(b as OrderStatus),
          )
          .map(([status, n]) => ({
            label: statusLabel(status),
            value: n,
            display: formatCount(n),
            href: `/orders?status=${encodeURIComponent(status)}`,
          }));

  const trend = summary.salesTrend;
  const top = summary.topProducts;
  const nothing =
    stats.length === 0 &&
    attention.length === 0 &&
    byStatus === undefined &&
    trend === undefined &&
    top === undefined;

  return (
    <div className="space-y-6">
      {stats.length > 0 && (
        <section aria-label="Key figures">
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{stats}</dl>
        </section>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        {attention.length > 0 && (
          <Card title="Needs attention">
            <ul className="divide-y divide-line-200">
              {attention.map((item) => (
                <li key={item.label}>
                  <Link
                    to={item.to}
                    className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm text-ink-900 no-underline hover:text-wine-700"
                  >
                    <span>{item.label}</span>
                    <span className="font-semibold tabular-nums">{formatCount(item.count)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {byStatus !== undefined && (
          <Card title="Orders by status">
            {statusBars.length === 0 ? (
              <p className="text-sm text-ink-600">No orders placed in this period.</p>
            ) : (
              <BarList title={`Orders placed, ${rangeText(summary.range)}`} bars={statusBars} />
            )}
          </Card>
        )}
        {trend !== undefined && (
          <Card title="Sales, last 30 days">
            <ColumnChart
              title="Net sales per day"
              summary={trendSummary(trend)}
              columns={['Day', 'Net sales']}
              bars={trend.map((point) => ({
                label: formatDay(point.date),
                value: Number(point.netSales) || 0,
                display: `${formatAmount(point.netSales)} · ${formatCount(point.orders)} orders`,
              }))}
            />
          </Card>
        )}
        {top !== undefined && (
          <Card title="Top products, last 7 days">
            {top.length === 0 ? (
              <p className="text-sm text-ink-600">No sales in the last 7 days.</p>
            ) : (
              <BarList
                title="Units sold"
                bars={top.map((p) => ({
                  label: p.name,
                  value: p.unitsSold,
                  display: `${formatCount(p.unitsSold)} units · ${formatAmount(p.revenue)}`,
                }))}
              />
            )}
          </Card>
        )}
      </div>
      {nothing && (
        <p className="text-sm text-ink-600">
          Your role has no dashboard figures. Use the menu to open your modules.
        </p>
      )}
      {canReports && (
        <p className="text-sm">
          <Link to="/reports" className="text-wine-700">
            Open reports
          </Link>{' '}
          for more detail, exports and printing.
        </p>
      )}
    </div>
  );
}

function trendSummary(trend: DashboardSummary['salesTrend']): string {
  const points = trend ?? [];
  if (points.length === 0) return 'No days in this window.';
  let total = 0;
  let best = points[0];
  for (const point of points) {
    const value = Number(point.netSales) || 0;
    total += value;
    if (best === undefined || value > (Number(best.netSales) || 0)) best = point;
  }
  const totalText = formatAmount(total.toFixed(2));
  return best === undefined || (Number(best.netSales) || 0) <= 0
    ? `Total ${totalText}.`
    : `Total ${totalText}. Best day ${formatDay(best.date)} with ${formatAmount(best.netSales)}.`;
}
