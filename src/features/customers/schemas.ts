/**
 * The status form mirrors ecommerce-api `SetCustomerStatusBody`; the API stays the judge (its
 * field errors are shown with `applyApiError`).
 */
import { z } from 'zod';

export const statusSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, 'Write the reason for this change.')
    .max(500, 'At most 500 characters.'),
});
export type StatusValues = z.infer<typeof statusSchema>;
