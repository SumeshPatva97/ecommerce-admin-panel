/**
 * How report values read on screen. The API sends money, decimals and percentages as 2-decimal
 * strings (they may be negative: credit notes, refunds), whole numbers as numbers, times as ISO
 * UTC (shown in India time) and days as `YYYY-MM-DD`.
 */
import { formatDate, formatDateTime } from '@/lib/dates';
import { formatINR } from '@/lib/money';

import { words } from './catalogue';
import type { ColumnType, ReportColumn } from './types';

const count = new Intl.NumberFormat('en-IN');

export function formatCount(value: number): string {
  return count.format(value);
}

/** "1499.00" → "₹1,499"; "-250.50" → "−₹250.50". */
export function formatAmount(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('-')) return `−${formatINR(trimmed.slice(1))}`;
  return formatINR(trimmed);
}

/** "12.40" → "+12.4%", "-3.00" → "−3%". */
export function formatChange(value: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  const text = `${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
  if (n > 0) return `+${text}`;
  if (n < 0) return `−${text}`;
  return text;
}

/** An India business day `YYYY-MM-DD` → "13 Nov 2026". */
export function formatDay(isoDate: string): string {
  return formatDate(`${isoDate}T00:00:00+05:30`) || isoDate;
}

/** A report period: a day, `2026-W45`, `2026-11`, `FY2026-27`, or `from..to`. */
export function periodLabel(key: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return formatDay(key);
  const range = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(key);
  if (range !== null) return `${formatDay(range[1] ?? '')} – ${formatDay(range[2] ?? '')}`;
  return key;
}

/** Columns that hold codes such as `PARTIALLY_REFUNDED`: shown as words. */
const CODE_COLUMNS = new Set([
  'status',
  'paymentStatus',
  'paymentMethod',
  'method',
  'variantStatus',
  'productStatus',
  'promotionStatus',
  'couponStatus',
  'scope',
  'supplyType',
  'documentType',
  'discountType',
  'section',
]);

export const NUMERIC_TYPES: ReadonlySet<ColumnType> = new Set([
  'int',
  'money',
  'decimal',
  'percent',
]);

export function formatValue(type: ColumnType, value: unknown, key = ''): string {
  if (value === null || value === undefined || value === '') return '—';
  switch (type) {
    case 'money':
      return typeof value === 'string' ? formatAmount(value) : String(value);
    case 'percent':
      return `${String(value)}%`;
    case 'decimal':
      return String(value);
    case 'int':
      return typeof value === 'number' ? formatCount(value) : String(value);
    case 'datetime':
      return typeof value === 'string' ? formatDateTime(value) || value : String(value);
    case 'date':
      return typeof value === 'string' ? formatDay(value) : String(value);
    case 'boolean':
      return value === true ? 'Yes' : value === false ? 'No' : String(value);
    case 'string': {
      const text = String(value);
      if (key === 'bucket') return periodLabel(text);
      if (CODE_COLUMNS.has(key) && /^[A-Z][A-Z_]*$/.test(text)) return words(text);
      return text;
    }
  }
}

export function formatCell(column: ReportColumn, value: unknown): string {
  return formatValue(column.type, value, column.key);
}

/**
 * Internal ids (`productId`, `categoryId`, …) are left off the screen; exports keep them for
 * matching with other systems. The provider's payment id stays (masked by the API).
 */
const INTERNAL_IDS = new Set([
  'orderId',
  'productId',
  'variantId',
  'categoryId',
  'brandId',
  'collectionId',
  'customerId',
  'paymentId',
  'couponId',
  'promotionId',
]);

export function visibleColumns(columns: readonly ReportColumn[]): ReportColumn[] {
  return columns.filter((column) => !INTERNAL_IDS.has(column.key));
}

/** Plain-language names for report-specific values the API adds to a report. */
export const EXTRA_LABELS: Record<string, string> = {
  groupBy: 'Grouped by',
  basis: 'Figures',
  mode: 'Count',
  level: 'Shown per',
  metric: 'Ranked by',
  limit: 'Rows',
  depth: 'Category level',
  section: 'Section',
  b2clThreshold: 'B2C large from',
  globalThreshold: 'Default low-stock level',
  variantsMissingCost: 'Variants without cost price',
  costingMethod: 'Costing method',
  b2bEnabled: 'B2B invoicing',
};
