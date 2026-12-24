/**
 * Form rules of the coupon and promotion editors. They repeat the API's rules
 * (coupons.rules.ts / promotions.rules.ts, API_DOCUMENTATION.md §4.9) with the same messages, so
 * mistakes show before saving; the API stays the judge and its field errors land on the fields.
 */
import { z } from 'zod';

import { istInputTime, istInputToIso, isoToIstInput, MONEY_INPUT } from './format';
import {
  APPLICABILITY_KEYS,
  type Applicability,
  type Coupon,
  type CouponBody,
  type DiscountType,
  type Promotion,
  type PromotionBody,
  type PromotionScope,
} from './types';

type Issue = (path: string, message: string) => void;

const COUPON_PATTERN = /^[A-Z0-9_-]{3,32}$/;

export const COUPON_MESSAGES = {
  code: 'Use 3–32 letters, numbers, hyphens or underscores.',
  usageRequired: 'Usage limit is required when usage limit is enabled.',
  usageZero: 'Must be at least 1 when usage limit is enabled.',
  wholeNumber: 'Must be a whole number of at least 1.',
  expiryAfterStart: 'Expiry must be after the start date.',
} as const;

/** Discount value and cap, shared by coupons and promotions. */
function discountRules(
  v: { discountType: DiscountType; discountValue: string; maxDiscountAmount: string },
  issue: Issue,
) {
  if (v.discountValue === '') {
    issue('discountValue', 'Enter the discount.');
  } else if (!MONEY_INPUT.test(v.discountValue)) {
    issue('discountValue', 'Use a number with up to 2 decimals, e.g. 10 or 499.50.');
  } else if (v.discountType === 'PERCENTAGE') {
    const value = Number(v.discountValue);
    if (value <= 0 || value > 100) {
      issue('discountValue', 'Percentage must be between 0.01 and 100.');
    }
  } else if (Number(v.discountValue) <= 0) {
    issue('discountValue', 'Must be greater than 0.');
  }
  if (v.discountType === 'PERCENTAGE' && v.maxDiscountAmount !== '') {
    if (!MONEY_INPUT.test(v.maxDiscountAmount)) {
      issue('maxDiscountAmount', 'Use an amount with up to 2 decimals, e.g. 500.');
    } else if (Number(v.maxDiscountAmount) <= 0) {
      issue('maxDiscountAmount', 'Must be greater than 0.');
    }
  }
}

/** Start and end: both required, the end after the start and, for a new record, in the future. */
function windowRules(
  start: string,
  end: string,
  fields: { start: string; end: string },
  messages: { startMissing: string; endMissing: string; endAfterStart: string; future: string },
  creating: boolean,
  issue: Issue,
) {
  const from = istInputTime(start);
  const to = istInputTime(end);
  if (start === '') issue(fields.start, messages.startMissing);
  else if (Number.isNaN(from)) issue(fields.start, 'Enter a valid date and time.');
  if (end === '') issue(fields.end, messages.endMissing);
  else if (Number.isNaN(to)) issue(fields.end, 'Enter a valid date and time.');
  else if (!Number.isNaN(from) && to <= from) issue(fields.end, messages.endAfterStart);
  else if (creating && to <= Date.now()) issue(fields.end, messages.future);
}

const issueFor =
  (ctx: z.RefinementCtx): Issue =>
  (path, message) =>
    ctx.addIssue({ code: 'custom', path: path.split('.'), message });

// Coupons ---------------------------------------------------------------------------------------

const applicabilityShape = Object.fromEntries(
  APPLICABILITY_KEYS.map((key) => [key, z.array(z.string())]),
) as Record<keyof Applicability, z.ZodArray<z.ZodString>>;

export function emptyApplicability(): Applicability {
  return Object.fromEntries(APPLICABILITY_KEYS.map((key) => [key, []])) as unknown as Applicability;
}

/**
 * `creating`: a new coupon (its expiry must be in the future). `usedCount`: redemptions so far
 * (a usage limit cannot go below it).
 */
export function couponSchema({ creating, usedCount }: { creating: boolean; usedCount: number }) {
  return z
    .object({
      code: z.string().trim().toUpperCase(),
      description: z.string().trim().max(200, 'At most 200 characters.'),
      discountType: z.enum(['PERCENTAGE', 'FIXED_AMOUNT']),
      discountValue: z.string().trim(),
      maxDiscountAmount: z.string().trim(),
      minOrderValue: z.string().trim(),
      startsAt: z.string(),
      expiresAt: z.string(),
      usageLimitEnabled: z.boolean(),
      usageLimit: z.string().trim(),
      perCustomerLimit: z.string().trim(),
      firstOrderOnly: z.boolean(),
      isCombinableWithPromotions: z.boolean(),
      isPublic: z.boolean(),
      active: z.boolean(),
      applicability: z.object(applicabilityShape),
    })
    .superRefine((v, ctx) => {
      const issue = issueFor(ctx);
      if (!COUPON_PATTERN.test(v.code)) issue('code', COUPON_MESSAGES.code);
      discountRules(v, issue);
      if (v.minOrderValue !== '' && !MONEY_INPUT.test(v.minOrderValue)) {
        issue('minOrderValue', 'Use an amount with up to 2 decimals, e.g. 4999.');
      }
      windowRules(
        v.startsAt,
        v.expiresAt,
        { start: 'startsAt', end: 'expiresAt' },
        {
          startMissing: 'Enter the start date and time.',
          endMissing: 'Enter the expiry date and time.',
          endAfterStart: COUPON_MESSAGES.expiryAfterStart,
          future: 'Expiry must be in the future.',
        },
        creating,
        issue,
      );
      if (v.usageLimitEnabled) {
        const limit = Number(v.usageLimit);
        if (v.usageLimit === '') issue('usageLimit', COUPON_MESSAGES.usageRequired);
        else if (!/^-?\d+(\.\d+)?$/.test(v.usageLimit)) {
          issue('usageLimit', COUPON_MESSAGES.wholeNumber);
        } else if (limit === 0) issue('usageLimit', COUPON_MESSAGES.usageZero);
        else if (!Number.isSafeInteger(limit) || limit < 1) {
          issue('usageLimit', COUPON_MESSAGES.wholeNumber);
        } else if (limit < usedCount) {
          issue('usageLimit', `Cannot be lower than redemptions already used (${usedCount}).`);
        }
      }
      if (v.perCustomerLimit !== '') {
        const limit = Number(v.perCustomerLimit);
        if (!/^\d+$/.test(v.perCustomerLimit) || limit < 1) {
          issue('perCustomerLimit', COUPON_MESSAGES.wholeNumber);
        } else if (limit > 1_000_000) {
          issue('perCustomerLimit', 'At most 1,000,000.');
        }
      }
    });
}
export type CouponValues = z.infer<ReturnType<typeof couponSchema>>;

export function couponValues(c: Coupon | null, now = Date.now()): CouponValues {
  const applicability = emptyApplicability();
  for (const key of APPLICABILITY_KEYS) applicability[key] = [...(c?.applicability[key] ?? [])];
  return {
    code: c?.code ?? '',
    description: c?.description ?? '',
    discountType: c?.discountType ?? 'PERCENTAGE',
    discountValue: c?.discountValue ?? '',
    maxDiscountAmount: c?.maxDiscountAmount ?? '',
    minOrderValue: c?.minOrderValue ?? '',
    startsAt: c === null ? isoToIstInput(new Date(now).toISOString()) : isoToIstInput(c.startsAt),
    expiresAt: isoToIstInput(c?.expiresAt),
    usageLimitEnabled: c?.usageLimitEnabled ?? false,
    usageLimit: c?.usageLimit === null || c?.usageLimit === undefined ? '' : String(c.usageLimit),
    perCustomerLimit:
      c?.perCustomerLimit === null || c?.perCustomerLimit === undefined
        ? ''
        : String(c.perCustomerLimit),
    firstOrderOnly: c?.firstOrderOnly ?? false,
    isCombinableWithPromotions: c?.isCombinableWithPromotions ?? false,
    isPublic: c?.isPublic ?? false,
    active: c === null ? true : c.status === 'ACTIVE',
    applicability,
  };
}

const unique = (ids: readonly string[]) => [...new Set(ids)];

/** The whole create body. Edits send only what differs from the loaded coupon (`changedFields`). */
export function couponBody(v: CouponValues): CouponBody {
  const applicability = emptyApplicability();
  for (const key of APPLICABILITY_KEYS) applicability[key] = unique(v.applicability[key]);
  return {
    code: v.code,
    description: v.description === '' ? null : v.description,
    discountType: v.discountType,
    discountValue: v.discountValue,
    maxDiscountAmount:
      v.discountType === 'PERCENTAGE' && v.maxDiscountAmount !== '' ? v.maxDiscountAmount : null,
    minOrderValue: v.minOrderValue === '' ? null : v.minOrderValue,
    startsAt: istInputToIso(v.startsAt) ?? '',
    expiresAt: istInputToIso(v.expiresAt) ?? '',
    usageLimitEnabled: v.usageLimitEnabled,
    usageLimit: v.usageLimitEnabled ? Number(v.usageLimit) : null,
    perCustomerLimit: v.perCustomerLimit === '' ? null : Number(v.perCustomerLimit),
    firstOrderOnly: v.firstOrderOnly,
    isCombinableWithPromotions: v.isCombinableWithPromotions,
    isPublic: v.isPublic,
    applicability,
    status: v.active ? 'ACTIVE' : 'INACTIVE',
  };
}

/** Edit body: status has its own buttons, so a form save never sends it. */
export function couponEditBody(v: CouponValues): Omit<CouponBody, 'status'> {
  const body: Partial<CouponBody> = couponBody(v);
  delete body.status;
  return body as Omit<CouponBody, 'status'>;
}

/**
 * The keys of `next` whose value differs from `before`; keys left undefined in `next` are
 * skipped. A PATCH built this way never re-sends a date rounded to the minute by the form.
 */
export function changedFields<T extends object>(next: T, before: T): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(next) as (keyof T)[]) {
    const value = next[key];
    if (value === undefined) continue;
    if (JSON.stringify(value) !== JSON.stringify(before[key])) out[key] = value;
  }
  return out;
}

// Promotions ------------------------------------------------------------------------------------

export const SCOPE_NOUNS: Record<PromotionScope, string> = {
  PRODUCT: 'product',
  CATEGORY: 'category',
  BRAND: 'brand',
  COLLECTION: 'collection',
};

export function promotionSchema({ creating }: { creating: boolean }) {
  return z
    .object({
      name: z
        .string()
        .trim()
        .min(3, 'Must be at least 3 characters.')
        .max(100, 'Must be at most 100 characters.'),
      scope: z.enum(['PRODUCT', 'CATEGORY', 'BRAND', 'COLLECTION']),
      targetIds: z.array(z.string()),
      includeDescendants: z.boolean(),
      discountType: z.enum(['PERCENTAGE', 'FIXED_AMOUNT']),
      discountValue: z.string().trim(),
      maxDiscountAmount: z.string().trim(),
      startsAt: z.string(),
      endsAt: z.string(),
      priority: z.string().trim(),
      publish: z.enum(['DRAFT', 'SCHEDULED']),
    })
    .superRefine((v, ctx) => {
      const issue = issueFor(ctx);
      const ids = unique(v.targetIds);
      if (ids.length === 0) issue('targetIds', `Choose at least one ${SCOPE_NOUNS[v.scope]}.`);
      else if (ids.length > 500) issue('targetIds', 'At most 500 targets.');
      discountRules(v, issue);
      windowRules(
        v.startsAt,
        v.endsAt,
        { start: 'startsAt', end: 'endsAt' },
        {
          startMissing: 'Enter the start date and time.',
          endMissing: 'Enter the end date and time.',
          endAfterStart: 'End must be after the start date.',
          future: 'End must be in the future.',
        },
        creating,
        issue,
      );
      if (v.priority !== '') {
        const priority = Number(v.priority);
        if (!/^\d+$/.test(v.priority) || priority < 1 || priority > 100) {
          issue('priority', 'Use a whole number from 1 to 100.');
        }
      }
    });
}
export type PromotionValues = z.infer<ReturnType<typeof promotionSchema>>;

export function promotionValues(p: Promotion | null, now = Date.now()): PromotionValues {
  return {
    name: p?.name ?? '',
    scope: p?.scope ?? 'PRODUCT',
    targetIds: [...(p?.targetIds ?? [])],
    includeDescendants: p?.includeDescendants ?? true,
    discountType: p?.discountType ?? 'PERCENTAGE',
    discountValue: p?.discountValue ?? '',
    maxDiscountAmount: p?.maxDiscountAmount ?? '',
    startsAt: p === null ? isoToIstInput(new Date(now).toISOString()) : isoToIstInput(p.startsAt),
    endsAt: isoToIstInput(p?.endsAt),
    priority: p === null ? '' : String(p.priority),
    publish: 'DRAFT',
  };
}

/** The whole create body (`status` only on create). Edits go through `changedFields`. */
export function promotionBody(v: PromotionValues, creating: boolean): PromotionBody {
  return {
    name: v.name,
    scope: v.scope,
    targetIds: unique(v.targetIds),
    ...(v.scope === 'CATEGORY' ? { includeDescendants: v.includeDescendants } : {}),
    discountType: v.discountType,
    discountValue: v.discountValue,
    maxDiscountAmount:
      v.discountType === 'PERCENTAGE' && v.maxDiscountAmount !== '' ? v.maxDiscountAmount : null,
    startsAt: istInputToIso(v.startsAt) ?? '',
    endsAt: istInputToIso(v.endsAt) ?? '',
    ...(v.priority !== '' ? { priority: Number(v.priority) } : {}),
    ...(creating ? { status: v.publish } : {}),
  };
}
