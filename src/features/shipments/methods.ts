/**
 * Shipping methods — `/admin/shipping/methods` (ecommerce-api shipping.routes.ts, shipping.methods.ts,
 * shipping.schemas.ts; API_DOCUMENTATION.md §4.12; ADMIN_PANEL_LAYOUT.md §8.6). PROVISIONAL
 * (OQ-07): the API charges every method its flat `charge` (free from `freeAbove`); the weight and
 * zone types are stored but not yet priced differently, and there is no pincode rule per method.
 * Delete is a soft delete with no restore; the API refuses it while orders use the method.
 */
import { z } from 'zod';

import { api } from '@/lib/apiClient';
import type { Money, PageMeta } from '@/types/api';

export const RATE_TYPES = ['FLAT', 'FREE_ABOVE', 'WEIGHT_BASED', 'ZONE_BASED'] as const;
export type RateType = (typeof RATE_TYPES)[number];
export const RATE_TYPE_LABELS: Record<RateType, string> = {
  FLAT: 'Flat charge',
  FREE_ABOVE: 'Free above an amount',
  WEIGHT_BASED: 'Weight-based (charged flat for now)',
  ZONE_BASED: 'Zone-based (charged flat for now)',
};

export type MethodStatus = 'ACTIVE' | 'INACTIVE';
export type MethodStatusFilter = MethodStatus | 'DELETED';

export type ShippingMethod = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  rateType: RateType;
  charge: Money;
  freeAbove: Money | null;
  estimatedDaysMin: number | null;
  estimatedDaysMax: number | null;
  codAllowed: boolean;
  codCharge: Money;
  status: MethodStatus;
  sortOrder: number;
  deleted: boolean;
  createdAt: string;
  updatedAt: string;
};

export type MethodListQuery = { page: number; q?: string; status?: MethodStatusFilter };

export type MethodBody = {
  code: string;
  name: string;
  description: string | null;
  rateType: RateType;
  charge: Money;
  freeAbove: Money | null;
  estimatedDaysMin: number | null;
  estimatedDaysMax: number | null;
  codAllowed: boolean;
  codCharge: Money;
  status: MethodStatus;
  sortOrder: number;
};

export const METHOD_PAGE_SIZE = 25;

export const shippingMethodKeys = {
  all: () => ['admin', 'shipping-methods'] as const,
  list: (query: MethodListQuery) => ['admin', 'shipping-methods', 'list', query] as const,
  detail: (id: string) => ['admin', 'shipping-methods', 'detail', id] as const,
};

export async function listShippingMethods(query: MethodListQuery, signal?: AbortSignal) {
  const result = await api.get<ShippingMethod[], PageMeta>('/admin/shipping/methods', {
    params: { ...query, limit: METHOD_PAGE_SIZE },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

export async function getShippingMethod(id: string, signal?: AbortSignal) {
  return (await api.get<ShippingMethod>(`/admin/shipping/methods/${id}`, { signal })).data;
}

export async function createShippingMethod(body: MethodBody) {
  return (await api.post<ShippingMethod>('/admin/shipping/methods', body)).data;
}

export async function updateShippingMethod(id: string, body: Partial<MethodBody>) {
  return (await api.patch<ShippingMethod>(`/admin/shipping/methods/${id}`, body)).data;
}

export async function deleteShippingMethod(id: string) {
  return (await api.delete<{ id: string; deleted: true }>(`/admin/shipping/methods/${id}`)).data;
}

// Form ------------------------------------------------------------------------------------------

/** The API's money rule (lib/money.ts `MONEY_PATTERN`). */
const MONEY_INPUT = /^\d{1,10}(\.\d{1,2})?$/;
const moneyMessage = 'Use an amount with up to 2 decimals, e.g. 99 or 49.50.';
const days = z
  .string()
  .trim()
  .refine((v) => v === '' || (/^\d{1,2}$/.test(v) && Number(v) <= 60), 'Use 0 to 60 days.');

export const methodSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z_]{2,20}$/, 'Use 2–20 capital letters or underscores.'),
    name: z.string().trim().min(2, 'At least 2 characters.').max(100, 'At most 100 characters.'),
    description: z.string().trim().max(500, 'At most 500 characters.'),
    rateType: z.enum(RATE_TYPES),
    charge: z.string().trim().regex(MONEY_INPUT, moneyMessage),
    freeAbove: z
      .string()
      .trim()
      .refine((v) => v === '' || MONEY_INPUT.test(v), moneyMessage),
    estimatedDaysMin: days,
    estimatedDaysMax: days,
    codAllowed: z.boolean(),
    codCharge: z.string().trim(),
    active: z.boolean(),
    sortOrder: z
      .string()
      .trim()
      .refine((v) => /^\d{1,7}$/.test(v) && Number(v) <= 1_000_000, 'Enter a whole number from 0.'),
  })
  .superRefine((v, ctx) => {
    if (v.codAllowed && !MONEY_INPUT.test(v.codCharge)) {
      ctx.addIssue({ code: 'custom', path: ['codCharge'], message: moneyMessage });
    }
    if (
      v.estimatedDaysMin !== '' &&
      v.estimatedDaysMax !== '' &&
      Number(v.estimatedDaysMin) > Number(v.estimatedDaysMax)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['estimatedDaysMax'],
        message: 'Minimum days must not exceed maximum days.',
      });
    }
  });
export type MethodValues = z.infer<typeof methodSchema>;

export const METHOD_FIELDS = [
  'code',
  'name',
  'description',
  'rateType',
  'charge',
  'freeAbove',
  'estimatedDaysMin',
  'estimatedDaysMax',
  'codAllowed',
  'codCharge',
  'sortOrder',
] as const;

/** "99.00" → "99"; keeps paise when there are any. */
const moneyInput = (value: Money) => value.replace(/\.00$/, '');

export function methodValues(m: ShippingMethod | null): MethodValues {
  return {
    code: m?.code ?? '',
    name: m?.name ?? '',
    description: m?.description ?? '',
    rateType: m?.rateType ?? 'FLAT',
    charge: m === null ? '' : moneyInput(m.charge),
    freeAbove: m?.freeAbove == null ? '' : moneyInput(m.freeAbove),
    estimatedDaysMin: m?.estimatedDaysMin == null ? '' : String(m.estimatedDaysMin),
    estimatedDaysMax: m?.estimatedDaysMax == null ? '' : String(m.estimatedDaysMax),
    codAllowed: m?.codAllowed ?? false,
    codCharge: m === null ? '0' : moneyInput(m.codCharge),
    active: m === null ? true : m.status === 'ACTIVE',
    sortOrder: String(m?.sortOrder ?? 0),
  };
}

const daysOrNull = (v: string) => (v === '' ? null : Number(v));

export function methodBody(v: MethodValues): MethodBody {
  return {
    code: v.code,
    name: v.name,
    description: v.description === '' ? null : v.description,
    rateType: v.rateType,
    charge: v.charge,
    freeAbove: v.freeAbove === '' ? null : v.freeAbove,
    estimatedDaysMin: daysOrNull(v.estimatedDaysMin),
    estimatedDaysMax: daysOrNull(v.estimatedDaysMax),
    codAllowed: v.codAllowed,
    codCharge: v.codAllowed ? v.codCharge : '0',
    status: v.active ? 'ACTIVE' : 'INACTIVE',
    sortOrder: Number(v.sortOrder),
  };
}

/** "3–5 days", "Up to 5 days", "From 3 days" or "—". */
export function etaText(min: number | null, max: number | null): string {
  const unit = (n: number) => (n === 1 ? 'day' : 'days');
  if (min !== null && max !== null) {
    return min === max ? `${min} ${unit(min)}` : `${min}–${max} days`;
  }
  if (max !== null) return `Up to ${max} ${unit(max)}`;
  if (min !== null) return `From ${min} ${unit(min)}`;
  return '—';
}
