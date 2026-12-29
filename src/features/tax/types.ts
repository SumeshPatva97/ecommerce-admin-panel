/**
 * GST & tax — shapes of ecommerce-api `modules/tax` (tax.mapper.ts, tax.settings.ts,
 * lib/tax/dto.ts) and its request rules (tax.schemas.ts). API_DOCUMENTATION.md §4.10.
 * Rates and money travel as 2-decimal strings; dates as IST `YYYY-MM-DD`.
 */
import { z } from 'zod';

export const TAX_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type TaxStatus = (typeof TAX_STATUSES)[number];

export type TaxRate = {
  id: string;
  name: string;
  ratePercent: string;
  components: { cgst: string; sgst: string; utgst: string; igst: string };
  status: TaxStatus;
  isActive: boolean;
  /** Only on `GET /admin/tax/rates/:id`. */
  usage?: { assignments: number; hsnDefaults: number };
  createdAt: string;
  updatedAt: string;
};

export type HsnCode = {
  id: string;
  hsnCode: string;
  description: string | null;
  defaultTaxRateId: string | null;
  defaultTaxRate: { id: string; name: string; ratePercent: string } | null;
  createdAt: string;
  updatedAt: string;
};

export const TARGET_TYPES = ['PRODUCT', 'CATEGORY'] as const;
export type TargetType = (typeof TARGET_TYPES)[number];
export const TARGET_LABELS: Record<TargetType, string> = {
  PRODUCT: 'Product',
  CATEGORY: 'Category',
};

export const TARGET_PLURALS: Record<TargetType, string> = {
  PRODUCT: 'Products',
  CATEGORY: 'Categories',
};

export type TaxAssignment = {
  id: string;
  targetType: TargetType;
  targetId: string | null;
  targetName: string | null;
  taxRate: { id: string; name: string; ratePercent: string; status: TaxStatus };
  hsnCodeId: string | null;
  hsnCode: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  isCurrentlyEffective: boolean;
  createdAt: string;
  updatedAt: string;
};

export const SHIPPING_TREATMENTS = ['PROPORTIONAL', 'FIXED_RATE', 'EXEMPT'] as const;
export type ShippingTreatment = (typeof SHIPPING_TREATMENTS)[number];
export const SHIPPING_LABELS: Record<ShippingTreatment, string> = {
  PROPORTIONAL: 'Same rates as the items (proportional)',
  FIXED_RATE: 'One fixed rate',
  EXEMPT: 'Not taxed',
};

export const INVOICE_TRIGGERS = ['ON_SHIPPED', 'ON_CONFIRMED'] as const;
export type InvoiceTrigger = (typeof INVOICE_TRIGGERS)[number];
export const INVOICE_TRIGGER_LABELS: Record<InvoiceTrigger, string> = {
  ON_SHIPPED: 'When the order ships',
  ON_CONFIRMED: 'When the order is confirmed',
};

export type SellerAddress = {
  line1: string;
  line2?: string | null;
  city: string;
  pincode: string;
};

export type TaxSettings = {
  sellerGstin: string | null;
  sellerStateCode: string | null;
  sellerLegalName: string | null;
  sellerAddress: SellerAddress | null;
  pricesIncludeTax: boolean;
  shippingTaxTreatment: ShippingTreatment;
  shippingFixedTaxRateId: string | null;
  roundingMode: 'PER_LINE_HALF_UP';
  invoiceRoundOff: boolean;
  invoiceTrigger: InvoiceTrigger;
  invoicePrefix: string;
  creditNotePrefix: string;
};

export type TaxComponent = { component: string; ratePercent: string; amount: string };

export type TaxPreviewLine = {
  lineId: string;
  hsnCode: string | null;
  netLineValue: string;
  tax: { ratePercent: string; taxableValue: string; components: TaxComponent[]; taxAmount: string };
  lineTotal: string;
  variantId: string | null;
  sku: string | null;
  source: string;
  taxRateId: string | null;
};

export type TaxPreview = {
  computedAt: string;
  supplyType: 'INTRA_STATE' | 'INTER_STATE';
  pricesIncludeTax: boolean;
  lines: TaxPreviewLine[];
  shipping: {
    treatment: ShippingTreatment;
    netCharge: string;
    tax: {
      treatment: ShippingTreatment;
      taxableValue: string;
      components: { component: string; amount: string }[];
      taxAmount: string;
    };
    total: string;
  };
  totals: {
    taxableTotal: string;
    cgstTotal: string;
    sgstTotal: string;
    utgstTotal: string;
    igstTotal: string;
    taxTotal: string;
    totalBeforeRoundOff: string;
    roundOff: string;
    grandTotal: string;
  };
  resolvedAt: string;
  placeOfSupply: { stateCode: string; stateName: string };
  seller: { stateCode: string; gstin: string | null };
};

/** "3.00" → "3%"; "2.50" → "2.5%". */
export const formatPercent = (value: string): string => `${Number(value)}%`;

/** Today's date in India (the API's effective dates are IST calendar days). */
export function todayIst(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

/** "2026-12-24" → "24 Dec 2026". */
export function formatIstDate(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export type AssignmentState = 'CURRENT' | 'SCHEDULED' | 'ENDED';
export function assignmentState(row: TaxAssignment, today: string = todayIst()): AssignmentState {
  if (row.isCurrentlyEffective) return 'CURRENT';
  return row.effectiveFrom > today ? 'SCHEDULED' : 'ENDED';
}

// Forms ----------------------------------------------------------------------------------------

const RATE = /^\d{1,3}(\.\d{1,2})?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HSN = /^\d{4,8}$/;

const ratePercent = z
  .string()
  .trim()
  .min(1, 'Enter the rate.')
  .regex(RATE, 'Use a percentage like 3 or 2.50.')
  .refine((v) => Number(v) <= 100, 'Must be between 0 and 100.')
  // CGST and SGST are half the rate each, kept to 2 decimals.
  .refine(
    (v) => Math.round(Number(v) * 100) % 2 === 0,
    'Half of the rate must have at most 2 decimals.',
  );

export const rateSchema = z.object({
  name: z.string().trim().min(2, 'At least 2 characters.').max(100, 'At most 100 characters.'),
  ratePercent,
  status: z.enum(TAX_STATUSES),
});
export type RateValues = z.infer<typeof rateSchema>;

export const hsnSchema = z.object({
  hsnCode: z.string().trim().regex(HSN, 'HSN code must be 4–8 digits.'),
  description: z.string().trim().max(255, 'At most 255 characters.'),
  defaultTaxRateId: z.string(),
});
export type HsnValues = z.infer<typeof hsnSchema>;

const date = z.string().regex(DATE, 'Choose a date.');

export const assignmentSchema = z
  .object({
    targetType: z.enum(TARGET_TYPES),
    targetId: z.string().trim().min(1, 'Choose what this applies to.'),
    hsnCodeId: z.string().min(1, 'Choose an HSN code.'),
    taxRateId: z.string().min(1, 'Choose a tax rate.'),
    effectiveFrom: date,
    effectiveTo: z.union([z.literal(''), date]),
  })
  .refine((v) => v.effectiveTo === '' || v.effectiveTo >= v.effectiveFrom, {
    path: ['effectiveTo'],
    message: 'Must be on or after the start date.',
  });
export type AssignmentValues = z.infer<typeof assignmentSchema>;

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PREFIX = /^[A-Z]{2,8}$/;
const upper = (v: string) => v.trim().toUpperCase();

export const gstSettingsSchema = z
  .object({
    sellerLegalName: z
      .string()
      .trim()
      .refine((v) => v === '' || (v.length >= 2 && v.length <= 200), '2 to 200 characters.'),
    sellerGstin: z
      .string()
      .transform(upper)
      .refine((v) => v === '' || GSTIN.test(v), 'Enter a valid 15-character GSTIN.'),
    sellerStateCode: z
      .string()
      .trim()
      .refine((v) => v === '' || /^\d{2}$/.test(v), 'Use the 2-digit GST state code.'),
    line1: z.string().trim().max(150, 'At most 150 characters.'),
    line2: z.string().trim().max(150, 'At most 150 characters.'),
    city: z.string().trim().max(80, 'At most 80 characters.'),
    pincode: z.string().trim(),
    pricesIncludeTax: z.boolean(),
    shippingTaxTreatment: z.enum(SHIPPING_TREATMENTS),
    shippingFixedTaxRateId: z.string(),
    invoiceRoundOff: z.boolean(),
    invoiceTrigger: z.enum(INVOICE_TRIGGERS),
    invoicePrefix: z.string().transform(upper).pipe(z.string().regex(PREFIX, 'Use 2–8 letters.')),
    creditNotePrefix: z
      .string()
      .transform(upper)
      .pipe(z.string().regex(PREFIX, 'Use 2–8 letters.')),
  })
  .superRefine((v, ctx) => {
    if (
      v.sellerGstin !== '' &&
      v.sellerStateCode !== '' &&
      !v.sellerGstin.startsWith(v.sellerStateCode)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['sellerGstin'],
        message: 'The first 2 digits must match the state code.',
      });
    }
    const anyAddress = [v.line1, v.line2, v.city, v.pincode].some((part) => part !== '');
    if (anyAddress) {
      if (v.line1.length < 3) {
        ctx.addIssue({ code: 'custom', path: ['line1'], message: 'At least 3 characters.' });
      }
      if (v.city.length < 2) {
        ctx.addIssue({ code: 'custom', path: ['city'], message: 'Enter the city.' });
      }
      if (!/^[1-9]\d{5}$/.test(v.pincode)) {
        ctx.addIssue({ code: 'custom', path: ['pincode'], message: 'Enter a 6-digit pincode.' });
      }
    }
    if (v.shippingTaxTreatment === 'FIXED_RATE' && v.shippingFixedTaxRateId === '') {
      ctx.addIssue({
        code: 'custom',
        path: ['shippingFixedTaxRateId'],
        message: 'Choose the rate for shipping.',
      });
    }
  });
export type GstSettingsInput = z.input<typeof gstSettingsSchema>;
export type GstSettingsValues = z.output<typeof gstSettingsSchema>;

const money = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, 'Use an amount like 1499 or 1499.00.');

export const previewSchema = z.object({
  lines: z
    .array(
      z.object({
        hsnCode: z.string().trim().regex(HSN, '4–8 digits.'),
        ratePercent,
        netLineValue: money,
      }),
    )
    .min(1),
  shippingCharge: z.union([z.literal(''), money]),
  destinationStateCode: z
    .string()
    .trim()
    .regex(/^\d{2}$/, 'Use the 2-digit GST state code.'),
  at: z.union([z.literal(''), date]),
});
export type PreviewValues = z.infer<typeof previewSchema>;

/** "1499" → "1499.00" (the API wants 2 decimals). */
export const toMoney = (value: string): string => Number(value.trim()).toFixed(2);
