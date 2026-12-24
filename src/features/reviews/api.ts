/**
 * `/admin/reviews` (ecommerce-api reviews.routes.ts). `reviews.approve` and `reviews.delete` are
 * not critical keys: no change asks for re-authentication today and none takes an
 * Idempotency-Key. The screen still runs every change through `withReauth`, so a later
 * `REAUTH_REQUIRED` is handled without a code change. Approve, reject and delete recompute the
 * product's rating on the server.
 */
import { api } from '@/lib/apiClient';
import type { PageMeta } from '@/types/api';

import type { AdminReview, RejectBody, ReviewListQuery } from './types';
import { REVIEW_PAGE_SIZE } from './types';

export async function listReviews(query: ReviewListQuery, signal?: AbortSignal) {
  const result = await api.get<AdminReview[], PageMeta>('/admin/reviews', {
    params: { ...query, limit: REVIEW_PAGE_SIZE },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

/** `PENDING | REJECTED → APPROVED`; anything else is 409 `INVALID_STATE_TRANSITION`. */
export async function approveReview(reviewId: string): Promise<AdminReview> {
  return (await api.post<AdminReview>(`/admin/reviews/${reviewId}/approve`)).data;
}

/** `PENDING | APPROVED → REJECTED`, with a reason for the audit log. */
export async function rejectReview(reviewId: string, body: RejectBody): Promise<AdminReview> {
  return (await api.post<AdminReview>(`/admin/reviews/${reviewId}/reject`, body)).data;
}

/** Soft delete; the audit row keeps a copy of the text. */
export async function deleteReview(reviewId: string): Promise<{ id: string; deleted: true }> {
  return (await api.delete<{ id: string; deleted: true }>(`/admin/reviews/${reviewId}`)).data;
}
