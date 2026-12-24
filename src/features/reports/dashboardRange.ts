/** The dashboard's period: presets and the range in the address (India business days). */
import { formatDay } from './format';
import { daysBetween, isRealDate, shiftDate } from './query';
import type { DateWindow } from './types';

/** Longest range the summary accepts. */
export const DASHBOARD_MAX_DAYS = 366;

export type Preset = 'today' | 'yesterday' | '7d' | '30d' | 'month';

export const PRESETS: { id: Preset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'month', label: 'This month' },
];

export function presetRange(preset: Preset, today: string): DateWindow {
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday': {
      const day = shiftDate(today, -1);
      return { from: day, to: day };
    }
    case '7d':
      return { from: shiftDate(today, -6), to: today };
    case '30d':
      return { from: shiftDate(today, -29), to: today };
    case 'month':
      return { from: `${today.slice(0, 7)}-01`, to: today };
  }
}

/** The dashboard's range from the address: both dates or neither (= today). */
export function readDashboardRange(params: URLSearchParams): Partial<DateWindow> {
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  if (!isRealDate(from) || !isRealDate(to) || to < from) return {};
  if (daysBetween(from, to) > DASHBOARD_MAX_DAYS) return {};
  return { from, to };
}

export function rangeText(range: DateWindow): string {
  return range.from === range.to
    ? formatDay(range.from)
    : `${formatDay(range.from)} – ${formatDay(range.to)}`;
}
