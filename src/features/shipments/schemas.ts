/**
 * Shipment forms. They mirror ecommerce-api `shipping.schemas.ts` so most mistakes are caught
 * before sending; the API stays the judge (its field errors are shown with `applyApiError`).
 */
import { z } from 'zod';

import { SHIPMENT_STATUSES } from './types';

const max = (n: number) => z.string().trim().max(n, `At most ${n} characters.`);

/** `awbSchema`: 6–30 letters or digits (the API upper-cases it). */
export const AWB_PATTERN = /^[A-Za-z0-9]{6,30}$/;
const AWB_MESSAGE = 'Use 6–30 letters or digits, no spaces.';
const WHOLE = /^\d+$/;
const DECIMAL = /^\d{1,3}(\.\d{1,2})?$/;

const status = z.enum(SHIPMENT_STATUSES, { message: 'Choose a status.' });

export const createSchema = z
  .object({
    mode: z.enum(['all', 'choose']),
    items: z.array(
      z.object({ orderItemId: z.string(), left: z.number(), quantity: z.string().trim() }),
    ),
    createWithProvider: z.boolean(),
    courier: z.string().trim(),
    awb: z.string().trim(),
    weight: z.string().trim(),
    length: z.string().trim(),
    width: z.string().trim(),
    height: z.string().trim(),
  })
  .superRefine((v, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message });
    if (!v.createWithProvider) {
      if (v.courier.length < 2 || v.courier.length > 30) {
        issue(['courier'], 'Enter the courier name (2–30 characters).');
      }
      if (v.awb !== '' && !AWB_PATTERN.test(v.awb)) issue(['awb'], AWB_MESSAGE);
    }
    const grams = Number(v.weight);
    if (!WHOLE.test(v.weight) || grams < 1 || grams > 100_000) {
      issue(['weight'], 'Enter the weight in grams, from 1 to 100000.');
    }
    const sides = ['length', 'width', 'height'] as const;
    const given = sides.filter((side) => v[side] !== '');
    if (given.length > 0) {
      for (const side of sides) {
        const value = Number(v[side]);
        if (!DECIMAL.test(v[side]) || value <= 0 || value > 500) {
          issue([side], 'Enter centimetres above 0, up to 500.');
        }
      }
    }
    if (v.mode === 'choose') {
      let total = 0;
      v.items.forEach((item, index) => {
        const qty = item.quantity === '' ? 0 : Number(item.quantity);
        if (!WHOLE.test(item.quantity || '0') || qty > item.left) {
          issue(['items', index, 'quantity'], `Enter 0 to ${item.left}.`);
        } else total += qty;
      });
      if (total === 0 && v.items.length > 0) {
        issue(['items'], 'Choose at least one item to ship.');
      }
    }
  });
export type CreateValues = z.infer<typeof createSchema>;

export const statusSchema = z.object({
  status: z
    .string()
    .refine((s) => (SHIPMENT_STATUSES as readonly string[]).includes(s), 'Choose a status.'),
  note: max(1000),
});
export type StatusValues = z.infer<typeof statusSchema>;

export const courierSchema = z
  .object({
    courier: z.string().trim(),
    awb: z.string().trim(),
    note: max(1000),
  })
  .superRefine((v, ctx) => {
    if (v.courier !== '' && (v.courier.length < 2 || v.courier.length > 30)) {
      ctx.addIssue({ code: 'custom', path: ['courier'], message: 'Use 2–30 characters.' });
    }
    if (v.awb !== '' && !AWB_PATTERN.test(v.awb)) {
      ctx.addIssue({ code: 'custom', path: ['awb'], message: AWB_MESSAGE });
    }
  });
export type CourierValues = z.infer<typeof courierSchema>;

export const trackingSchema = z.object({
  status,
  location: max(200),
  description: max(500).min(1, 'Say what happened.'),
  occurredAt: z
    .string()
    .refine((v) => v !== '' && !Number.isNaN(new Date(v).getTime()), 'Enter the date and time.'),
});
export type TrackingValues = z.infer<typeof trackingSchema>;
