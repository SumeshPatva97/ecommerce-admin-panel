/**
 * Refund forms. They mirror ecommerce-api `refunds.schemas.ts` so most mistakes are caught before
 * sending; the API stays the judge (its field errors are shown with `applyApiError`).
 */
import { z } from 'zod';

import { istLocalToIso } from './format';
import { CREATE_METHODS } from './types';

const max = (n: number) => z.string().trim().max(n, `At most ${n} characters.`);
const required = (n: number, message: string) => max(n).min(1, message);

export const approveSchema = z.object({ note: max(500) });
/** A Superadmin approving their own request (maker-checker, OQ-64). */
export const justifiedApproveSchema = z.object({
  note: required(500, 'Write why you approve your own request.'),
});
export type ApproveValues = z.infer<typeof approveSchema>;

export const retrySchema = z.object({ note: max(500) });
export type RetryValues = z.infer<typeof retrySchema>;

export const completeSchema = z.object({
  utr: required(40, 'Enter the UTR or payout reference.'),
  transferredAt: z
    .string()
    .min(1, 'Enter when the money was sent.')
    .refine((v) => istLocalToIso(v) !== null, 'Enter a date and time.')
    .refine((v) => {
      const iso = istLocalToIso(v);
      return iso === null || Date.parse(iso) <= Date.now();
    }, 'The time cannot be in the future.'),
  note: max(500),
});
export type CompleteValues = z.infer<typeof completeSchema>;

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

export const createSchema = z
  .object({
    scope: z.enum(['FULL', 'ITEMS']),
    /** Quantity per order line, as typed ('' or '0' = not refunded). */
    quantities: z.record(z.string(), z.string()),
    restock: z.boolean(),
    shippingRefund: z
      .string()
      .trim()
      .refine((v) => v === '' || MONEY.test(v), 'Enter an amount such as 50 or 49.50.'),
    method: z.enum(CREATE_METHODS),
    reasonCode: z.string().regex(/^[A-Z_]{2,40}$/, 'Choose a reason.'),
    reason: required(500, 'Write a short reason.'),
  })
  .superRefine((values, ctx) => {
    if (values.scope !== 'ITEMS') return;
    const picked = Object.values(values.quantities).filter((q) => Number(q) > 0);
    const shipping = values.shippingRefund === '' ? 0 : Number(values.shippingRefund);
    if (picked.length === 0 && !(shipping > 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['scope'],
        message: 'Choose at least one item or a shipping amount.',
      });
    }
  });
export type CreateValues = z.infer<typeof createSchema>;
