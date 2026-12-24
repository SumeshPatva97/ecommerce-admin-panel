/**
 * `/admin/coupons` and `/admin/promotions` (ecommerce-api `modules/coupons/coupons.routes.ts`,
 * `modules/promotions/promotions.routes.ts`). None of these routes asks for re-authentication or
 * an `Idempotency-Key` today; pages still send every change through `withReauth`, so a 403
 * `REAUTH_REQUIRED` would be handled if the API starts asking.
 */
import { api } from '@/lib/apiClient';
import type { PageMeta } from '@/types/api';

import type {
  Coupon,
  CouponBody,
  CouponStatus,
  CouponUsage,
  CouponUsageStatus,
  CouponUsageSummary,
  Deleted,
  DiscountType,
  Promotion,
  PromotionBody,
  PromotionScope,
  PromotionStatus,
} from './types';

/** Admin lists: 25 per page by default, at most 100 (core/http/pagination.ts). */
export const PAGE_SIZE = 25;

// Coupons ---------------------------------------------------------------------------------------

export type CouponQuery = {
  page?: number;
  q?: string;
  status?: CouponStatus;
  validity?: 'active' | 'scheduled' | 'expired';
  discountType?: DiscountType;
};

export async function listCoupons(query: CouponQuery, signal?: AbortSignal) {
  const result = await api.get<Coupon[], PageMeta>('/admin/coupons', {
    params: { limit: PAGE_SIZE, ...query },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

export async function getCoupon(id: string, signal?: AbortSignal): Promise<Coupon> {
  return (await api.get<Coupon>(`/admin/coupons/${id}`, { signal })).data;
}

export async function createCoupon(body: CouponBody): Promise<Coupon> {
  return (await api.post<Coupon>('/admin/coupons', body)).data;
}

/** Only the fields that changed. `code` is refused once the coupon has been used. */
export async function updateCoupon(id: string, body: Partial<CouponBody>): Promise<Coupon> {
  return (await api.patch<Coupon>(`/admin/coupons/${id}`, body)).data;
}

/** Soft delete; refused with 409 `IN_USE` once the coupon has been used (deactivate it). */
export async function deleteCoupon(id: string): Promise<Deleted> {
  return (await api.delete<Deleted>(`/admin/coupons/${id}`)).data;
}

export type UsageQuery = { page?: number; status?: CouponUsageStatus };

export async function listCouponUsage(id: string, query: UsageQuery, signal?: AbortSignal) {
  const result = await api.get<CouponUsage[], PageMeta & { summary: CouponUsageSummary }>(
    `/admin/coupons/${id}/usage`,
    { params: { limit: PAGE_SIZE, ...query }, signal },
  );
  return { items: result.data, meta: result.meta };
}

// Promotions ------------------------------------------------------------------------------------

export type PromotionQuery = {
  page?: number;
  q?: string;
  status?: PromotionStatus;
  scope?: PromotionScope;
  /** YYYY-MM-DD, India time: promotions still running on or after this day. */
  from?: string;
  /** YYYY-MM-DD, India time: promotions starting on or before this day. */
  to?: string;
};

export async function listPromotions(query: PromotionQuery, signal?: AbortSignal) {
  const result = await api.get<Promotion[], PageMeta>('/admin/promotions', {
    params: { limit: PAGE_SIZE, ...query },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

export async function getPromotion(id: string, signal?: AbortSignal): Promise<Promotion> {
  return (await api.get<Promotion>(`/admin/promotions/${id}`, { signal })).data;
}

export async function createPromotion(body: PromotionBody): Promise<Promotion> {
  return (await api.post<Promotion>('/admin/promotions', body)).data;
}

/**
 * Only the fields that changed. Once the end date has passed, a change of the dates or the
 * status is refused with 409 `INVALID_STATE_TRANSITION`.
 */
export async function updatePromotion(
  id: string,
  body: Partial<PromotionBody>,
): Promise<Promotion> {
  return (await api.patch<Promotion>(`/admin/promotions/${id}`, body)).data;
}

/** Only DRAFT / SCHEDULED / EXPIRED and never applied to an order; else 409 `IN_USE`. */
export async function deletePromotion(id: string): Promise<Deleted> {
  return (await api.delete<Deleted>(`/admin/promotions/${id}`)).data;
}

/** ACTIVE | SCHEDULED → PAUSED; else 409 `INVALID_STATE_TRANSITION`. */
export async function pausePromotion(id: string): Promise<Promotion> {
  return (await api.post<Promotion>(`/admin/promotions/${id}/pause`)).data;
}

/** PAUSED → SCHEDULED / ACTIVE / EXPIRED by its dates; else 409 `INVALID_STATE_TRANSITION`. */
export async function resumePromotion(id: string): Promise<Promotion> {
  return (await api.post<Promotion>(`/admin/promotions/${id}/resume`)).data;
}
