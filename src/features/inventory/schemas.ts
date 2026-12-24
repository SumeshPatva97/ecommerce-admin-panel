/**
 * Form rules that mirror ecommerce-api `inventory.schemas.ts` (`MovementBody`, `ThresholdBody`),
 * so most mistakes are caught before the request.
 */
import { z } from 'zod';

import {
  MAX_MOVEMENT_ITEMS,
  MOVEMENT_TYPES,
  REASON_CODES,
  type MovementBody,
  type MovementType,
  type ReasonCode,
} from './types';

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
const REFERENCE = /^[A-Za-z0-9 _\-/.#]{1,64}$/;
/** SKU_PATTERN of the API, after `upper(trim())`. */
export const SKU = /^[A-Z0-9_-]{1,32}$/;
/** BARCODE_PATTERN of the API (what the lookup accepts). */
export const CODE = /^[A-Z0-9_-]{1,64}$/;

export function normalizeCode(value: string): string {
  return value.normalize('NFC').trim().toUpperCase();
}

export const isDecrease = (type: MovementType) =>
  type === 'STOCK_OUT' || type === 'ADJUSTMENT_DECREASE';

export const movementLineSchema = z.object({
  /** Known after a scan; a pasted or linked line has only its SKU and the API resolves it. */
  variantId: z.string(),
  sku: z.string(),
  /** Look the SKU up to show its name and stock (off for pasted lists, to spare the API). */
  check: z.boolean(),
  quantity: z
    .string()
    .trim()
    .refine((v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 100_000, {
      message: 'Enter a whole number from 1 to 100000.',
    }),
  unitCost: z.string().trim(),
});

export const movementSchema = z
  .object({
    type: z.enum(MOVEMENT_TYPES),
    reasonCode: z
      .union([z.enum(REASON_CODES), z.literal('')])
      .refine((v) => v.length > 0, { message: 'Choose a reason.' }),
    reference: z
      .string()
      .trim()
      .refine((v) => v === '' || REFERENCE.test(v), {
        message: 'Up to 64 letters, digits, spaces or _ - / . #',
      }),
    note: z.string().trim().max(500, 'Up to 500 characters.'),
    items: z
      .array(movementLineSchema)
      .min(1, 'Add at least one item.')
      .max(MAX_MOVEMENT_ITEMS, `At most ${MAX_MOVEMENT_ITEMS} items in one movement.`),
  })
  .superRefine((values, ctx) => {
    const needsNote = values.type.startsWith('ADJUSTMENT_') || values.reasonCode === 'OTHER';
    if (needsNote && values.note === '') {
      ctx.addIssue({
        code: 'custom',
        path: ['note'],
        message: 'A note is needed for adjustments and for reason Other.',
      });
    }
    if (values.reference !== '' && values.note.length + values.reference.length > 490) {
      ctx.addIssue({
        code: 'custom',
        path: ['note'],
        message: 'Note and reference together must stay under 490 characters.',
      });
    }
    values.items.forEach((item, index) => {
      if (values.type !== 'STOCK_IN' || item.unitCost === '') return;
      if (!MONEY.test(item.unitCost)) {
        ctx.addIssue({
          code: 'custom',
          path: ['items', index, 'unitCost'],
          message: 'Enter an amount such as 510 or 510.50.',
        });
      }
    });
    const seen = new Map<string, number>();
    values.items.forEach((item, index) => {
      const key = item.sku;
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['items', index, 'sku'],
          message: 'This item is already in the list.',
        });
      }
      seen.set(key, index);
    });
  });

export type MovementLine = z.infer<typeof movementLineSchema>;
export type MovementValues = z.infer<typeof movementSchema>;

export function movementBody(values: MovementValues): MovementBody {
  const note = values.note.trim();
  const reference = values.reference.trim();
  return {
    type: values.type,
    reasonCode: values.reasonCode as ReasonCode,
    ...(note !== '' ? { note } : {}),
    ...(reference !== '' ? { reference } : {}),
    items: values.items.map((item) => ({
      ...(item.variantId !== '' ? { variantId: item.variantId } : { sku: item.sku }),
      quantity: Number(item.quantity),
      ...(values.type === 'STOCK_IN' && item.unitCost.trim() !== ''
        ? { unitCost: item.unitCost.trim() }
        : {}),
    })),
  };
}

export const thresholdSchema = z
  .object({
    useDefault: z.boolean(),
    value: z.string().trim(),
  })
  .superRefine((values, ctx) => {
    if (values.useDefault) return;
    const n = Number(values.value);
    if (!/^\d+$/.test(values.value) || n > 10_000) {
      ctx.addIssue({
        code: 'custom',
        path: ['value'],
        message: 'Enter a whole number from 0 to 10000.',
      });
    }
  });

export type ThresholdValues = z.infer<typeof thresholdSchema>;

/**
 * Lines pasted from a spreadsheet: `SKU, quantity` (comma, tab or spaces), one per line.
 * Returns the lines it understood and the line numbers it did not.
 */
export function parsePastedLines(text: string): {
  lines: { sku: string; quantity: string }[];
  bad: number[];
} {
  const lines: { sku: string; quantity: string }[] = [];
  const bad: number[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const row = raw.trim();
    if (row === '') return;
    const parts = row.split(/[,\t;]|\s+/).filter((p) => p.trim() !== '');
    const sku = normalizeCode(parts[0] ?? '');
    const quantity = (parts[1] ?? '1').trim();
    if (!SKU.test(sku) || !/^\d+$/.test(quantity) || parts.length > 2) {
      // A header row such as "sku,quantity" is skipped quietly.
      if (index === 0 && /^sku$/i.test(parts[0] ?? '')) return;
      bad.push(index + 1);
      return;
    }
    lines.push({ sku, quantity });
  });
  return { lines, bad };
}
