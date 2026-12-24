/**
 * Display and input helpers of the marketing screens. Generic ones (India-time date inputs, a
 * money check) live here until they are moved to `src/lib`.
 */
import { formatDateTime } from '@/lib/dates';
import { formatINR } from '@/lib/money';
import type { Money } from '@/types/api';

import type { DiscountType, Promotion } from './types';

const IST_OFFSET_MS = 330 * 60_000;
const LOCAL_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** ISO time → `datetime-local` value in India time ("2026-12-24T10:30"); '' for none. */
export function isoToIstInput(iso: string | null | undefined): string {
  if (iso === null || iso === undefined) return '';
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '';
  return new Date(time + IST_OFFSET_MS).toISOString().slice(0, 16);
}

/** `datetime-local` value read as India time → ISO with offset; null when it is not a time. */
export function istInputToIso(value: string): string | null {
  if (!LOCAL_PATTERN.test(value)) return null;
  const iso = `${value}:00+05:30`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

/** Milliseconds of a `datetime-local` value read as India time; NaN when it is not one. */
export function istInputTime(value: string): number {
  const iso = istInputToIso(value);
  return iso === null ? Number.NaN : Date.parse(iso);
}

/** The API's money pattern (lib/money.ts `MONEY_PATTERN`): up to 10 digits, 2 decimals. */
export const MONEY_INPUT = /^\d{1,10}(\.\d{1,2})?$/;

/** "10.00" → "10", "12.50" → "12.5". */
function trimDecimal(value: string): string {
  return value.includes('.') ? value.replace(/\.?0+$/, '') : value;
}

/** "10% off" / "₹500 off", with the cap when there is one. */
export function discountText(type: DiscountType, value: Money, cap: Money | null = null): string {
  if (type === 'PERCENTAGE') {
    const base = `${trimDecimal(value)}% off`;
    return cap === null ? base : `${base}, up to ${formatINR(cap)}`;
  }
  return `${formatINR(value)} off`;
}

/** "13 Nov 2026, 4:05 pm – 30 Nov 2026, 11:59 pm" in India time. */
export function windowText(start: string | null, end: string | null): string {
  const from = start === null ? 'Now' : formatDateTime(start);
  const to = end === null ? 'no end' : formatDateTime(end);
  return `${from} – ${to}`;
}

export const optionalDateTime = (iso: string | null): string =>
  iso === null ? '—' : formatDateTime(iso);

/**
 * The API's D-63 rule (promotions.rules.ts `hasEnded`): a promotion whose end date has passed is
 * final — stored EXPIRED, or a published or paused one after its end. A draft is never final.
 */
export function promotionEnded(p: Pick<Promotion, 'status' | 'endsAt'>, now = Date.now()): boolean {
  if (p.status === 'EXPIRED') return true;
  if (p.status === 'DRAFT') return false;
  return p.endsAt !== null && Date.parse(p.endsAt) <= now;
}

/** Plural noun for a count: "1 product", "3 products". */
export function countOf(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}
