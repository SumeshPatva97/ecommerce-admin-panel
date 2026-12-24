/**
 * Order action forms. They mirror ecommerce-api `orders.schemas.ts` so most mistakes are caught
 * before sending; the API stays the judge (its field errors are shown with `applyApiError`).
 */
import { z } from 'zod';

import { CANCEL_REASONS, REFUND_METHODS } from './types';

const max = (n: number) => z.string().trim().max(n, `At most ${n} characters.`);
const required = (n: number, message: string) => max(n).min(1, message);

export const statusSchema = z.object({
  note: max(1000),
  shipmentId: z.string(),
});
export type StatusValues = z.infer<typeof statusSchema>;

export const cancelSchema = z.object({
  reasonCode: z
    .string()
    .refine((v) => (CANCEL_REASONS as readonly string[]).includes(v), 'Choose a reason.'),
  comment: required(500, 'Write a short comment.'),
  refundInitiate: z.boolean(),
  refundMethod: z
    .string()
    .refine((v) => v === '' || (REFUND_METHODS as readonly string[]).includes(v)),
  restock: z.boolean(),
  notifyCustomer: z.boolean(),
});
export type CancelValues = z.infer<typeof cancelSchema>;

export const approveSchema = z.object({
  comment: max(500),
  refundInitiate: z.boolean(),
});
export type ApproveValues = z.infer<typeof approveSchema>;

export const noteSchema = z.object({
  note: required(1000, 'Write the note first.'),
});
export type NoteValues = z.infer<typeof noteSchema>;
