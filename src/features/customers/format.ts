import { isApiError } from '@/lib/apiClient';

import type { CustomerAddress } from './types';

/** A saved address as display lines (name first, GSTIN last). */
export function addressLines(a: CustomerAddress): string[] {
  const cityLine = [a.city, a.district].filter(Boolean).join(', ');
  return [
    a.fullName,
    a.companyName,
    a.line1,
    a.line2,
    a.landmark,
    cityLine,
    `${a.stateCode} ${a.postalCode}`,
    a.countryCode !== 'IN' ? a.countryCode : null,
    a.phone,
    a.gstin !== null ? `GSTIN ${a.gstin}` : null,
  ].filter((line): line is string => line !== null && line !== '');
}

/** List filters: a date (an India day for the API) and a whole order count. */
export const DATE_INPUT = /^\d{4}-\d{2}-\d{2}$/;
export const COUNT_INPUT = /^\d{1,6}$/;
export const MAX_MIN_ORDERS = 100_000;

/** 409 `INVALID_STATE_TRANSITION`: the status changed after the page was loaded. */
export const isStaleStatus = (error: unknown): boolean =>
  isApiError(error) && error.status === 409 && error.code === 'INVALID_STATE_TRANSITION';
