import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

import { FILTERS, words, type FilterKey, type ReportDef } from '../catalogue';
import {
  EXTRA_LABELS,
  formatAmount,
  formatCell,
  formatChange,
  formatCount,
  formatDay,
  formatValue,
  NUMERIC_TYPES,
  visibleColumns,
} from '../format';
import { filterValueText, valueText } from '../summary';
import type { ColumnType, ReportColumn, ReportData, ReportRow } from '../types';
import { BarList } from './Charts';

const th = 'border-b border-line-200 px-3 py-2 font-medium text-ink-600';
const td = 'border-b border-line-200 px-3 py-2 align-top';

/**
 * A report table built from the columns the API sends. Numbers line up on the right; the totals
 * row covers the whole filtered set, not just this page. Wide tables scroll inside themselves
 * on screen and print in full.
 */
export function ReportTable({
  label,
  columns,
  rows,
  totals,
}: {
  label: string;
  columns: readonly ReportColumn[];
  rows: readonly ReportRow[];
  totals: ReportRow | null;
}) {
  const shown = visibleColumns(columns);
  const align = (type: ColumnType) => (NUMERIC_TYPES.has(type) ? 'text-right tabular-nums' : '');
  const hasTotals =
    totals !== null && shown.some((c) => totals[c.key] !== null && totals[c.key] !== undefined);
  return (
    <div
      role="region"
      aria-label={label}
      className="overflow-x-auto border border-line-200 bg-white print:overflow-visible print:border-0"
    >
      <table aria-label={label} className="w-full text-left text-sm print:text-xs">
        <thead>
          <tr>
            {shown.map((column) => (
              <th key={column.key} scope="col" className={cn(th, align(column.type))}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {shown.map((column) => (
                <td key={column.key} className={cn(td, align(column.type), 'break-words')}>
                  {formatCell(column, row[column.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {hasTotals && totals !== null && (
          <tfoot>
            <tr className="font-semibold">
              {shown.map((column, index) => {
                const value = totals[column.key];
                const empty = value === null || value === undefined;
                return (
                  <td key={column.key} className={cn(td, align(column.type))}>
                    {index === 0 && empty ? 'Total' : empty ? '' : formatCell(column, value)}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

const COMMON_KEYS = new Set([
  'reportKey',
  'reportVersion',
  'title',
  'filters',
  'columns',
  'rows',
  'totals',
  'notices',
  'generatedAt',
  'dataFreshness',
]);

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="border border-line-200 bg-white p-4 print:border-0 print:p-0"
    >
      <h3 className="mb-3 text-lg">{title}</h3>
      {children}
    </section>
  );
}

/** A small table of objects the API adds next to the main rows (GST state-wise, series). */
function ObjectTable({
  label,
  rows,
  types,
}: {
  label: string;
  rows: unknown[];
  types: Record<string, [string, ColumnType]>;
}) {
  const objects = rows.filter(
    (row): row is Record<string, unknown> => typeof row === 'object' && row !== null,
  );
  if (objects.length === 0) return <p className="text-sm text-ink-600">Nothing for this range.</p>;
  const keys = Object.keys(types);
  return (
    <div className="overflow-x-auto">
      <table aria-label={label} className="w-full text-left text-sm">
        <thead>
          <tr>
            {keys.map((key) => (
              <th
                key={key}
                scope="col"
                className={cn(th, NUMERIC_TYPES.has(types[key]?.[1] ?? 'string') && 'text-right')}
              >
                {types[key]?.[0]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {objects.map((row, index) => (
            <tr key={index}>
              {keys.map((key) => {
                const type = types[key]?.[1] ?? 'string';
                return (
                  <td
                    key={key}
                    className={cn(td, NUMERIC_TYPES.has(type) && 'text-right tabular-nums')}
                  >
                    {formatValue(type, row[key], key)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Comparison = {
  from: string;
  to: string;
  totals: Record<string, unknown>;
  changePercent: Record<string, string | null>;
};

type StatusSummary = {
  byStatus?: { status: string; count: number; amount: string }[];
  successRate?: string | null;
  meanApprovalHours?: string | null;
  meanCompletionHours?: string | null;
  slaHours?: number;
  completedWithinSlaPercent?: string | null;
};

const asObject = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/**
 * The blocks some reports add: the sales comparison, the payment and refund summaries, the GST
 * reconciliation with its state-wise and document-series tables, and single figures.
 */
export function ReportExtras({ def, data }: { def: ReportDef; data: ReportData }) {
  const blocks: ReactNode[] = [];
  const facts: [string, string][] = [];

  const comparison = asObject(data.comparison) as Comparison | null;
  if (comparison !== null) {
    const columns = new Map(data.columns.map((c) => [c.key, c]));
    const keys: [string, string][] = [
      ['orders', 'Orders'],
      ['orderValue', 'Order value'],
      ['netSales', 'Net sales'],
      ['netRevenue', 'Net revenue'],
    ];
    blocks.push(
      <Section key="comparison" title="Comparison">
        <p className="mb-2 text-sm text-ink-600">
          Compared with {formatDay(comparison.from)} – {formatDay(comparison.to)}
        </p>
        <div className="overflow-x-auto">
          <table
            aria-label="Comparison with the earlier period"
            className="w-full text-left text-sm"
          >
            <thead>
              <tr>
                <th scope="col" className={th}>
                  Figure
                </th>
                <th scope="col" className={cn(th, 'text-right')}>
                  Earlier period
                </th>
                <th scope="col" className={cn(th, 'text-right')}>
                  Change
                </th>
              </tr>
            </thead>
            <tbody>
              {keys.map(([key, label]) => {
                const column = columns.get(key);
                const change = comparison.changePercent[key];
                return (
                  <tr key={key}>
                    <td className={td}>{label}</td>
                    <td className={cn(td, 'text-right tabular-nums')}>
                      {column === undefined ? '—' : formatCell(column, comparison.totals[key])}
                    </td>
                    <td className={cn(td, 'text-right tabular-nums')}>
                      {change === null || change === undefined ? '—' : formatChange(change)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>,
    );
  }

  const summary = asObject(data.summary) as StatusSummary | null;
  if (summary !== null) {
    const byStatus = summary.byStatus ?? [];
    blocks.push(
      <Section key="summary" title="Summary">
        <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
          {summary.successRate !== undefined && (
            <>
              <dt className="text-ink-600">Success rate</dt>
              <dd>{summary.successRate === null ? '—' : `${summary.successRate}%`}</dd>
            </>
          )}
          {summary.meanApprovalHours !== undefined && (
            <>
              <dt className="text-ink-600">Average hours to approve</dt>
              <dd>{summary.meanApprovalHours ?? '—'}</dd>
            </>
          )}
          {summary.meanCompletionHours !== undefined && (
            <>
              <dt className="text-ink-600">Average hours to complete</dt>
              <dd>{summary.meanCompletionHours ?? '—'}</dd>
            </>
          )}
          {summary.completedWithinSlaPercent !== undefined && (
            <>
              <dt className="text-ink-600">Completed within {summary.slaHours ?? '—'} hours</dt>
              <dd>
                {summary.completedWithinSlaPercent === null
                  ? '—'
                  : `${summary.completedWithinSlaPercent}%`}
              </dd>
            </>
          )}
        </dl>
        {byStatus.length > 0 && (
          <BarList
            title="By status"
            bars={byStatus.map((s) => ({
              label: words(s.status),
              value: s.count,
              display: `${formatCount(s.count)} · ${formatAmount(s.amount)}`,
            }))}
          />
        )}
      </Section>,
    );
  }

  const reconciliation = asObject(data.reconciliation);
  if (reconciliation !== null) {
    blocks.push(
      <Section key="reconciliation" title="Check against invoices">
        <p className="text-sm">
          {reconciliation.matches === true
            ? 'Totals match the invoice records.'
            : 'Totals do not match the invoice records. Check before filing.'}
        </p>
      </Section>,
    );
  }
  if (Array.isArray(data.stateWise)) {
    blocks.push(
      <Section key="stateWise" title="Inter-state B2C by state">
        <ObjectTable
          label="Inter-state B2C by state"
          rows={data.stateWise}
          types={{
            posState: ['Place of supply', 'string'],
            taxableValue: ['Taxable value', 'money'],
            igst: ['IGST', 'money'],
          }}
        />
      </Section>,
    );
  }
  if (Array.isArray(data.documentSeries)) {
    blocks.push(
      <Section key="documentSeries" title="Document series">
        <ObjectTable
          label="Document series"
          rows={data.documentSeries}
          types={{
            documentType: ['Document', 'string'],
            firstNumber: ['First number', 'string'],
            lastNumber: ['Last number', 'string'],
            count: ['Count', 'int'],
          }}
        />
      </Section>,
    );
  }

  for (const [key, value] of Object.entries(data)) {
    if (COMMON_KEYS.has(key) || !(key in EXTRA_LABELS)) continue;
    if (value === null || value === undefined || typeof value === 'object') continue;
    const label = EXTRA_LABELS[key] ?? key;
    const text =
      key === 'b2clThreshold' && typeof value === 'string'
        ? formatAmount(value)
        : key === 'b2bEnabled'
          ? value === true
            ? 'On'
            : 'Off'
          : key in FILTERS
            ? filterValueText(def, key as FilterKey, value)
            : valueText(value);
    facts.push([label, text]);
  }
  if (facts.length > 0) {
    blocks.unshift(
      <dl key="facts" className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {facts.map(([label, text]) => (
          <div key={label} className="flex gap-2">
            <dt className="text-ink-600">{label}:</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>,
    );
  }
  if (blocks.length === 0) return null;
  return <div className="space-y-4">{blocks}</div>;
}

/** The report's own chart, when it has one and few enough rows to read. */
export function ReportChart({ def, data }: { def: ReportDef; data: ReportData }) {
  const chart = def.chart;
  if (chart === undefined || data.rows.length === 0) return null;
  const category = data.columns.find((c) => c.key === chart.category);
  const value = data.columns.find((c) => c.key === chart.value);
  if (category === undefined || value === undefined) return null;
  if (data.rows.length > 40) {
    return (
      <p className="text-sm text-ink-600">
        Too many rows for a chart. Group by a longer period to see one.
      </p>
    );
  }
  return (
    <div className="border border-line-200 bg-white p-4 print:border-0 print:p-0">
      <BarList
        title={chart.label}
        bars={data.rows.map((row) => ({
          label: formatCell(category, row[chart.category]),
          value: Number(row[chart.value]) || 0,
          display: formatCell(value, row[chart.value]),
        }))}
      />
    </div>
  );
}
