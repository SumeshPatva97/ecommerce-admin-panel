import { isApiError } from '@/lib/apiClient';

import type { Coupon, Promotion } from './types';

/** 409 `INVALID_STATE_TRANSITION`: the promotion moved on after the page loaded it. */
export const isStaleState = (error: unknown): boolean =>
  isApiError(error) && error.status === 409 && error.code === 'INVALID_STATE_TRANSITION';

export type CouponActions = { canActivate: boolean; canDeactivate: boolean; canDelete: boolean };

/** Activate / deactivate with `coupons.update`; delete with `coupons.delete` while never used. */
export function couponActions(coupon: Coupon, check: (perm: string) => boolean): CouponActions {
  const update = check('coupons.update');
  return {
    canActivate: update && coupon.status === 'INACTIVE',
    canDeactivate: update && coupon.status === 'ACTIVE',
    canDelete: check('coupons.delete') && coupon.usedCount === 0,
  };
}

export type PromotionActions = {
  canPublish: boolean;
  canUnpublish: boolean;
  canPause: boolean;
  canResume: boolean;
  canDelete: boolean;
};

/**
 * What the API accepts for the promotion's effective status (promotions.service.ts): publish a
 * draft and move a scheduled one back to draft (PATCH `status`, not once it has ended), pause an
 * active or scheduled one, resume a paused one, delete a draft, scheduled or expired one.
 * Whether it was applied to orders is only known to the API (409 `IN_USE`).
 */
export function promotionActions(
  promotion: Promotion,
  ended: boolean,
  check: (perm: string) => boolean,
): PromotionActions {
  const update = check('promotions.update');
  const status = promotion.status;
  return {
    canPublish: update && status === 'DRAFT',
    canUnpublish: update && status === 'SCHEDULED' && !ended,
    canPause: update && (status === 'ACTIVE' || status === 'SCHEDULED'),
    canResume: update && status === 'PAUSED',
    canDelete:
      check('promotions.delete') &&
      (status === 'DRAFT' || status === 'SCHEDULED' || status === 'EXPIRED'),
  };
}
