/**
 * Small helpers of the payment screens: list filters, India-time date inputs and the refund
 * estimate shown before the API confirms the amount.
 */
import type { AdminOrder } from '@/features/orders';
import { toPaise } from '@/lib/money';
import type { Money } from '@/types/api';

/** List filters: a date read by the API as an IST day; a UUID. */
export const DATE_INPUT = /^\d{4}-\d{2}-\d{2}$/;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MONEY_INPUT = /^\d{1,10}(\.\d{1,2})?$/;

export const pick = <T extends string>(list: readonly T[], value: string | null): T | undefined =>
  list.find((item) => item === value);

/** 149950 → "1499.50". */
export function fromPaise(paise: number): Money {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** True when two amounts differ by at least a paisa. */
export function differs(a: Money, b: Money): boolean {
  const x = toPaise(a);
  const y = toPaise(b);
  return x === null || y === null ? a !== b : x !== y;
}

/** A `datetime-local` value ("2026-12-24T10:30") read as India time → ISO with offset. */
export function istLocalToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const iso = `${value}:00+05:30`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

/** Now as a `datetime-local` value in India time (the latest a transfer time may be). */
export function istNowLocal(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 16);
}

const PAID = new Set(['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED']);

/**
 * What the order can still give back, as refunds.core.ts `createRefundForOrder` works it out:
 * the paid attempts (or the grand total of a paid COD order) less every refund not rejected.
 * In paise; null when the order has nothing paid.
 */
export function refundableLeft(order: AdminOrder): number | null {
  const paid = order.payments.filter((p) => PAID.has(p.status));
  const codPaid = order.paymentMethod === 'COD' && PAID.has(order.paymentStatus);
  if (paid.length === 0 && !codPaid) return null;
  const cap =
    paid.length > 0
      ? paid.reduce((sum, p) => sum + (toPaise(p.amount) ?? 0), 0)
      : (toPaise(order.totals.grandTotal) ?? 0);
  const prior = order.refunds
    .filter((r) => r.status !== 'REJECTED')
    .reduce((sum, r) => sum + (toPaise(r.amount) ?? 0), 0);
  return Math.max(0, cap - prior);
}

/** Order lines with what is left to refund on each (refunded on completion only; see below). */
export function refundableLines(order: AdminOrder) {
  return order.items
    .map((line) => ({ line, left: line.quantity - line.quantityRefunded }))
    .filter((row) => row.left > 0);
}

/**
 * The estimate of a part refund: each line's share of its line total (rounded half up to the
 * paisa) plus shipping. The API computes the binding amount itself — earlier refunds still open
 * can change it — and says so with 422 AMOUNT_MISMATCH; the screen then shows its figure.
 */
export function estimateLines(
  order: AdminOrder,
  picked: { orderItemId: string; quantity: number }[],
  shipping: Money,
): number {
  let total = toPaise(shipping) ?? 0;
  for (const { orderItemId, quantity } of picked) {
    const line = order.items.find((l) => l.id === orderItemId);
    if (line === undefined || quantity <= 0) continue;
    const lineTotal = toPaise(line.lineTotal) ?? 0;
    total +=
      quantity === line.quantity ? lineTotal : Math.round((lineTotal * quantity) / line.quantity);
  }
  return total;
}
