/**
 * Product form schemas. They mirror ecommerce-api `products.schemas.ts` so most mistakes are
 * caught before sending; the API stays the judge (its field errors are shown with
 * `applyApiError`). Every form value is a string; `to…Body` helpers build the API body.
 */
import { z } from 'zod';

import { toPaise } from '@/lib/money';

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
const WEIGHT = /^\d{1,7}(\.\d{1,3})?$/;
const SKU = /^[A-Z0-9_-]{1,32}$/;
const BARCODE = /^[A-Z0-9_-]{1,64}$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HSN = /^\d{4,8}$/;
const SKU_BASE = /^[A-Z0-9-]{2,16}$/;
const SKU_PATTERN = /^(?:\{[A-Za-z0-9_-]+\}|[A-Za-z0-9_-])+$/;
const DIMENSION = /^\d{1,6}$/;

const max = (n: number) => z.string().trim().max(n, `At most ${n} characters.`);

const optionalMatch = (pattern: RegExp, message: string, length = 200) =>
  max(length).refine((v) => v === '' || pattern.test(v), message);

const moneyMessage = 'Enter an amount such as 1499 or 1499.50.';
const requiredMoney = z
  .string()
  .trim()
  .min(1, 'Enter an amount.')
  .refine((v) => MONEY.test(v), moneyMessage)
  .refine((v) => (toPaise(v) ?? 0) > 0, 'Must be more than 0.');
const optionalMoney = optionalMatch(MONEY, moneyMessage, 14);
const sku = z
  .string()
  .trim()
  .min(1, 'Enter a SKU.')
  .transform((v) => v.toUpperCase())
  .refine((v) => SKU.test(v), 'Use up to 32 letters, digits, "-" or "_" (no spaces).');
const barcode = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine((v) => v === '' || BARCODE.test(v), 'Use up to 64 letters, digits, "-" or "_".');
const weight = optionalMatch(WEIGHT, 'Grams with up to 3 decimals, e.g. 4.25.', 12).refine(
  (v) => v === '' || Number(v) > 0,
  'Must be more than 0.',
);
const dimension = optionalMatch(DIMENSION, 'Whole millimetres, 0 to 100000.', 6).refine(
  (v) => v === '' || Number(v) <= 100_000,
  'Whole millimetres, 0 to 100000.',
);

type PriceValues = { mrp: string; sellingPrice: string; compareAtPrice: string };

/** `0 < selling price ≤ MRP`; compare-at price, when given, not below the selling price. */
function checkPrices(values: PriceValues, ctx: z.RefinementCtx): void {
  const mrp = toPaise(values.mrp);
  const selling = toPaise(values.sellingPrice);
  const compareAt = values.compareAtPrice === '' ? null : toPaise(values.compareAtPrice);
  if (mrp !== null && selling !== null && selling > mrp) {
    ctx.addIssue({
      code: 'custom',
      path: ['sellingPrice'],
      message: 'Selling price cannot be more than the MRP.',
    });
  }
  if (compareAt !== null && selling !== null && compareAt < selling) {
    ctx.addIssue({
      code: 'custom',
      path: ['compareAtPrice'],
      message: 'Compare-at price cannot be below the selling price.',
    });
  }
}

export const textOrNull = (value: string): string | null => {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};
const numberOrNull = (value: string): number | null => (value === '' ? null : Number(value));

// Create ----------------------------------------------------------------------------------------

export const createProductSchema = z
  .object({
    productType: z.enum(['SIMPLE', 'VARIABLE']),
    name: z.string().trim().min(2, 'At least 2 characters.').max(150, 'At most 150 characters.'),
    slug: optionalMatch(SLUG, 'Use lower-case letters, digits and single hyphens.', 160),
    categoryId: z.string().min(1, 'Choose a category.'),
    brandId: z.string(),
    shortDescription: max(300),
    hsnCode: optionalMatch(HSN, 'HSN code must be 4–8 digits.', 8),
    sku: z.string(),
    barcode,
    mrp: z.string(),
    sellingPrice: z.string(),
    compareAtPrice: optionalMoney,
    costPrice: optionalMoney,
    weightGrams: weight,
  })
  .superRefine((values, ctx) => {
    if (values.productType !== 'SIMPLE') return;
    const checks: [keyof typeof values, z.ZodType][] = [
      ['sku', sku],
      ['mrp', requiredMoney],
      ['sellingPrice', requiredMoney],
    ];
    for (const [field, schema] of checks) {
      const result = schema.safeParse(values[field]);
      if (!result.success) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: result.error.issues[0]?.message ?? 'Check this value.',
        });
      }
    }
    checkPrices(values, ctx);
  });
export type CreateProductValues = z.input<typeof createProductSchema>;

export function toCreateBody(values: z.output<typeof createProductSchema>) {
  const common = {
    name: values.name,
    ...(values.slug !== '' ? { slug: values.slug } : {}),
    categoryId: values.categoryId,
    brandId: values.brandId === '' ? null : values.brandId,
    shortDescription: textOrNull(values.shortDescription),
    hsnCode: textOrNull(values.hsnCode),
    // A new product cannot be published at once: it has no image yet (publish gate).
    status: 'DRAFT' as const,
  };
  if (values.productType === 'VARIABLE') return { productType: 'VARIABLE' as const, ...common };
  return {
    productType: 'SIMPLE' as const,
    ...common,
    variant: {
      sku: values.sku.trim().toUpperCase(),
      barcode: textOrNull(values.barcode),
      mrp: values.mrp.trim(),
      sellingPrice: values.sellingPrice.trim(),
      compareAtPrice: textOrNull(values.compareAtPrice),
      costPrice: textOrNull(values.costPrice),
      weightGrams: textOrNull(values.weightGrams),
      status: 'ACTIVE' as const,
    },
  };
}

// Edit tabs --------------------------------------------------------------------------------------

export const basicsSchema = z.object({
  name: z.string().trim().min(2, 'At least 2 characters.').max(150, 'At most 150 characters.'),
  slug: z
    .string()
    .trim()
    .min(1, 'Enter a web address name.')
    .max(160, 'At most 160 characters.')
    .refine((v) => SLUG.test(v), 'Use lower-case letters, digits and single hyphens.'),
  shortDescription: max(300),
  description: max(20_000),
  careInstructions: max(5_000),
  searchKeywords: max(500),
  isFeatured: z.boolean(),
  isNewArrival: z.boolean(),
  isBestSellerPinned: z.boolean(),
});
export type BasicsValues = z.infer<typeof basicsSchema>;

export const categorySchema = z.object({
  categoryId: z.string().min(1, 'Choose a category.'),
  brandId: z.string(),
});
export type CategoryValues = z.infer<typeof categorySchema>;

export const pricingSchema = z.object({
  hsnCode: optionalMatch(HSN, 'HSN code must be 4–8 digits.', 8),
});
export type PricingValues = z.infer<typeof pricingSchema>;

export const seoSchema = z.object({
  seoTitle: max(70),
  seoDescription: max(160),
  countryOfOrigin: max(80),
  manufacturerName: max(150),
  manufacturerAddress: max(1_000),
  importerName: max(150),
  importerAddress: max(1_000),
});
export type SeoValues = z.infer<typeof seoSchema>;

// Variants ---------------------------------------------------------------------------------------

export const variantSchema = z
  .object({
    sku,
    barcode,
    mrp: requiredMoney,
    sellingPrice: requiredMoney,
    compareAtPrice: optionalMoney,
    costPrice: optionalMoney,
    weightGrams: weight,
    lengthMm: dimension,
    widthMm: dimension,
    heightMm: dimension,
    status: z.enum(['ACTIVE', 'INACTIVE']),
  })
  .superRefine(checkPrices);
export type VariantValues = z.input<typeof variantSchema>;
export type VariantOutput = z.output<typeof variantSchema>;

/** Body for a new variant (`POST /products/:id/variants`) without its attribute values. */
export function toVariantBody(values: VariantOutput, withCost: boolean) {
  return {
    sku: values.sku,
    barcode: textOrNull(values.barcode),
    mrp: values.mrp,
    sellingPrice: values.sellingPrice,
    compareAtPrice: textOrNull(values.compareAtPrice),
    ...(withCost ? { costPrice: textOrNull(values.costPrice) } : {}),
    weightGrams: textOrNull(values.weightGrams),
    lengthMm: numberOrNull(values.lengthMm),
    widthMm: numberOrNull(values.widthMm),
    heightMm: numberOrNull(values.heightMm),
    status: values.status,
  };
}

/** Only the fields that changed, for `PATCH /product-variants/:id`. */
export function changedVariantFields(
  before: ReturnType<typeof toVariantBody>,
  after: ReturnType<typeof toVariantBody>,
): Partial<ReturnType<typeof toVariantBody>> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(after) as (keyof typeof after)[]) {
    if (after[key] !== before[key]) out[key] = after[key];
  }
  return out as Partial<ReturnType<typeof toVariantBody>>;
}

export const generateSchema = z
  .object({
    mrp: requiredMoney,
    sellingPrice: requiredMoney,
    compareAtPrice: optionalMoney,
    costPrice: optionalMoney,
    weightGrams: weight,
    status: z.enum(['ACTIVE', 'INACTIVE']),
    skuBase: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => v === '' || SKU_BASE.test(v), '2–16 letters, digits or "-".'),
    skuPattern: optionalMatch(SKU_PATTERN, 'Only {tokens}, letters, digits, "-" and "_".', 100),
  })
  .superRefine((values, ctx) => {
    checkPrices(values, ctx);
    const pattern = values.skuPattern === '' ? '{BASE}' : values.skuPattern;
    if (/\{base\}/i.test(pattern) && values.skuBase.trim() === '') {
      ctx.addIssue({
        code: 'custom',
        path: ['skuBase'],
        message: 'Enter a SKU start; the pattern uses {BASE}.',
      });
    }
  });
export type GenerateValues = z.input<typeof generateSchema>;
export type GenerateOutput = z.output<typeof generateSchema>;
