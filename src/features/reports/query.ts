/**
 * Report filters live in the address (`?from=…&to=…&status=…`). Only values the API accepts go
 * into a request; anything else in the address is ignored. Dates are India business days
 * (`YYYY-MM-DD`), the way the API reads them.
 */
import { FILTERS, optionsOf, type FilterKey, type ReportDef } from './catalogue';
import type { ReportQuery } from './types';

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const ISO_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const istDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today's date in India, `YYYY-MM-DD`. */
export function istToday(now: Date = new Date()): string {
  return istDay.format(now);
}

export function isRealDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** `YYYY-MM-DD` ± days. */
export function shiftDate(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return (
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1
  );
}

/** The month before the one `today` falls in, `YYYY-MM` (the usual GST return period). */
export function previousMonth(today: string): string {
  return shiftDate(`${today.slice(0, 7)}-01`, -1).slice(0, 7);
}

/** The raw values of the filter form, as strings (empty = not set). */
export type FilterValues = Record<string, string>;

function readFilter(def: ReportDef, key: FilterKey, raw: string | null): string | undefined {
  const value = raw?.trim() ?? '';
  if (value === '') return undefined;
  const spec = FILTERS[key];
  switch (spec.kind) {
    case 'select':
      return optionsOf(def, key).some((o) => o.value === value) ? value : undefined;
    case 'text':
      return spec.pattern.test(value) ? value : undefined;
    case 'lookup':
      return UUID.test(value) ? value : undefined;
    case 'checkbox':
      return value === 'true' || value === 'false' ? value : undefined;
  }
}

export type ReadQuery = {
  /** What is sent to the API (defaults filled in). */
  query: ReportQuery;
  page: number;
  /** What the filter form shows. */
  values: FilterValues;
};

/**
 * Required dates default to the last 30 days (GST: the previous month); best sellers leave the
 * window to the API (last 90 days); current-state reports take no dates.
 */
export function readReportQuery(def: ReportDef, params: URLSearchParams, today: string): ReadQuery {
  const query: ReportQuery = {};
  const values: FilterValues = {};
  if (def.dates !== 'none') {
    const period = params.get('period') ?? '';
    const from = params.get('from') ?? '';
    const to = params.get('to') ?? '';
    if (def.monthly === true && ISO_MONTH.test(period)) {
      query.period = period;
      values.period = period;
    } else if (isRealDate(from) && isRealDate(to)) {
      query.from = from;
      query.to = to;
      values.from = from;
      values.to = to;
    } else if (def.dates === 'required') {
      if (def.monthly === true) {
        query.period = previousMonth(today);
        values.period = query.period;
      } else {
        query.from = shiftDate(today, -29);
        query.to = today;
        values.from = query.from;
        values.to = query.to;
      }
    }
  }
  for (const key of def.filters) {
    const value = readFilter(def, key, params.get(key));
    if (value === undefined) continue;
    values[key] = value;
    const spec = FILTERS[key];
    query[key] =
      spec.kind === 'checkbox'
        ? value === 'true'
        : key === 'limit' || key === 'depth'
          ? Number(value)
          : value;
  }
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  return { query, page, values };
}

/**
 * Checks the form before it goes into the address; returns a message, or null when it is fine.
 * The API checks the same rules again.
 */
export function checkValues(def: ReportDef, values: FilterValues): string | null {
  const dates = checkDates(def, values);
  if (dates !== null) return dates;
  for (const key of def.filters) {
    const spec = FILTERS[key];
    const value = values[key]?.trim() ?? '';
    if (spec.kind === 'text' && value !== '' && !spec.pattern.test(value)) {
      return `${spec.label}: ${spec.hint ?? 'check the value'}.`;
    }
  }
  return null;
}

function checkDates(def: ReportDef, values: FilterValues): string | null {
  if (def.dates === 'none') return null;
  if (def.monthly === true && (values.period ?? '') !== '') {
    return ISO_MONTH.test(values.period ?? '') ? null : 'Pick a month.';
  }
  const from = values.from ?? '';
  const to = values.to ?? '';
  if (from === '' && to === '' && def.dates === 'optional') return null;
  if (!isRealDate(from) || !isRealDate(to)) {
    return def.monthly === true
      ? 'Pick a month, or both a start and an end date.'
      : 'Pick both a start and an end date.';
  }
  if (to < from) return 'The end date must be on or after the start date.';
  if (daysBetween(from, to) > def.maxDays) {
    return `Pick at most ${def.maxDays} days. Use export for a longer range.`;
  }
  return null;
}

/** The address for the form's values: empty and default values are left out. */
export function valuesToParams(def: ReportDef, values: FilterValues): URLSearchParams {
  const next = new URLSearchParams();
  if (def.dates !== 'none') {
    if (def.monthly === true && (values.period ?? '') !== '') {
      next.set('period', values.period ?? '');
    } else if ((values.from ?? '') !== '' && (values.to ?? '') !== '') {
      next.set('from', values.from ?? '');
      next.set('to', values.to ?? '');
    }
  }
  for (const key of def.filters) {
    const value = values[key]?.trim() ?? '';
    if (value === '') continue;
    const spec = FILTERS[key];
    if (spec.kind === 'checkbox' && value === String(spec.defaultValue)) continue;
    next.set(key, value);
  }
  return next;
}

/** Export takes the same filters as the screen, without the page. */
export function exportFilters(query: ReportQuery): ReportQuery {
  const rest = { ...query };
  delete rest.page;
  return rest;
}
