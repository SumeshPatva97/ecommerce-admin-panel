/** The reject form mirrors ecommerce-api `RejectReviewBody`; the API stays the judge. */
import { z } from 'zod';

export const rejectSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Write a reason of at least 3 characters.')
    .max(300, 'At most 300 characters.'),
  shareWithCustomer: z.boolean(),
});
export type RejectValues = z.infer<typeof rejectSchema>;
