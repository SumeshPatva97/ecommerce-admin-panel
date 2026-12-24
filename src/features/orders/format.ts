import { toPaise } from '@/lib/money';
import type { Money } from '@/types/api';

const text = (record: Record<string, unknown>, key: string): string | null => {
  const value = record[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
};

/**
 * The address the order kept (checkout `addressSnapshot`) as display lines. The snapshot is
 * stored JSON, so every field is read defensively; unknown shapes give no lines.
 */
export function addressLines(snapshot: unknown): string[] {
  if (typeof snapshot !== 'object' || snapshot === null) return [];
  const a = snapshot as Record<string, unknown>;
  const state = text(a, 'stateName') ?? text(a, 'stateCode');
  const cityLine = [text(a, 'city'), text(a, 'district')].filter(Boolean).join(', ');
  const stateLine = [state, text(a, 'pincode')].filter(Boolean).join(' ');
  const gstin = text(a, 'gstin');
  return [
    text(a, 'fullName'),
    text(a, 'companyName'),
    text(a, 'line1'),
    text(a, 'line2'),
    text(a, 'landmark'),
    cityLine,
    stateLine,
    text(a, 'country'),
    text(a, 'phone'),
    gstin !== null ? `GSTIN ${gstin}` : null,
  ].filter((line): line is string => line !== null && line !== '');
}

/** True for an amount other than zero (zero rows of the totals are left out). */
export const nonZero = (value: Money): boolean => {
  const paise = toPaise(value.replace(/^-/, ''));
  return paise === null || paise !== 0;
};

/** Money that may be negative (round-off): "-0.40" → "−₹0.40". */
export function signedMoney(value: Money, format: (v: Money) => string): string {
  return value.startsWith('-') ? `−${format(value.slice(1))}` : format(value);
}

/** List filters: an amount as the API takes it, and a date (read by the API as an IST day). */
export const MONEY_INPUT = /^\d{1,10}(\.\d{1,2})?$/;
export const DATE_INPUT = /^\d{4}-\d{2}-\d{2}$/;
