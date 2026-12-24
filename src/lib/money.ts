import type { Money } from '@/types/api';

const MONEY_PATTERN = /^(\d+)(?:\.(\d{1,2}))?$/;

/**
 * "1499.00" → 149900. Display helpers compare amounts in integer paise; the storefront never
 * computes an authoritative price (FRONTEND_STRUCTURE.md §3). Returns null for anything that is
 * not a plain non-negative amount.
 */
export function toPaise(value: Money): number | null {
  const match = MONEY_PATTERN.exec(value.trim());
  if (!match) return null;
  const rupees = Number(match[1]);
  const paise = Number((match[2] ?? '').padEnd(2, '0'));
  return rupees * 100 + paise;
}

const whole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const withPaise = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** formatINR("1499.00") → "₹1,499"; formatINR("1499.50") → "₹1,499.50". */
export function formatINR(value: Money): string {
  const paise = toPaise(value);
  if (paise === null) return value;
  return paise % 100 === 0 ? whole.format(paise / 100) : withPaise.format(paise / 100);
}

/** True when `mrp` is a higher amount than `price` (a struck-through MRP is worth showing). */
export function isDiscounted(price: Money, mrp: Money | null | undefined): boolean {
  if (mrp === null || mrp === undefined) return false;
  const a = toPaise(price);
  const b = toPaise(mrp);
  return a !== null && b !== null && b > a;
}

/** 149900 → "1499.00". */
function fromPaise(paise: number): Money {
  return `${Math.trunc(paise / 100)}.${String(paise % 100).padStart(2, '0')}`;
}

/**
 * For the guest cart only: unit price × quantity, in whole paise. A guest has no server cart to
 * ask, so these two helpers produce the *indicative* amounts the cart page labels as such; the
 * binding amounts always come from the API once the visitor is signed in.
 */
export function multiplyMoney(value: Money, quantity: number): Money | null {
  const paise = toPaise(value);
  return paise === null || !Number.isInteger(quantity) ? null : fromPaise(paise * quantity);
}

/** Sum of amounts; null when any of them is not an amount. */
export function sumMoney(values: readonly (Money | null)[]): Money | null {
  let total = 0;
  for (const value of values) {
    const paise = value === null ? null : toPaise(value);
    if (paise === null) return null;
    total += paise;
  }
  return fromPaise(total);
}
