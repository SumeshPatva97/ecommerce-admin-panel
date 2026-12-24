/**
 * Coupons and promotions as the API returns them (ecommerce-api `modules/coupons/coupons.mapper.ts`
 * and `modules/promotions/promotions.mapper.ts`). Money and percentages are decimal strings
 * ("499.00", "10.00"); times are ISO UTC.
 */
import type { Money } from '@/types/api';

export type DiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT';
export const DISCOUNT_TYPES: { value: DiscountType; label: string }[] = [
  { value: 'PERCENTAGE', label: 'Percentage' },
  { value: 'FIXED_AMOUNT', label: 'Fixed amount' },
];

// Coupons ---------------------------------------------------------------------------------------

export type CouponStatus = 'ACTIVE' | 'INACTIVE';
/** Worked out by the API for "now": an inactive coupon is INACTIVE whatever its dates. */
export type CouponValidity = 'ACTIVE' | 'SCHEDULED' | 'EXPIRED' | 'INACTIVE';

export const APPLICABILITY_KEYS = [
  'includeProductIds',
  'includeCategoryIds',
  'includeBrandIds',
  'includeCollectionIds',
  'excludeProductIds',
  'excludeCategoryIds',
  'excludeBrandIds',
  'excludeCollectionIds',
] as const;
export type ApplicabilityKey = (typeof APPLICABILITY_KEYS)[number];
export type Applicability = Record<ApplicabilityKey, string[]>;

export type Coupon = {
  id: string;
  code: string;
  description: string | null;
  discountType: DiscountType;
  discountValue: Money;
  maxDiscountAmount: Money | null;
  minOrderValue: Money | null;
  startsAt: string | null;
  expiresAt: string | null;
  usageLimitEnabled: boolean;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  usedCount: number;
  /** Redemptions left; null = no limit. */
  remaining: number | null;
  firstOrderOnly: boolean;
  isCombinableWithPromotions: boolean;
  isPublic: boolean;
  status: CouponStatus;
  validity: CouponValidity;
  applicability: Applicability;
  createdAt: string;
  updatedAt: string;
};

/** `POST /admin/coupons` body (coupons.schemas.ts `CreateCouponBody`, strict). */
export type CouponBody = {
  code: string;
  description: string | null;
  discountType: DiscountType;
  discountValue: string;
  maxDiscountAmount: string | null;
  minOrderValue: string | null;
  startsAt: string;
  expiresAt: string;
  usageLimitEnabled: boolean;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  firstOrderOnly: boolean;
  isCombinableWithPromotions: boolean;
  isPublic: boolean;
  applicability: Applicability;
  status?: CouponStatus;
};

export type CouponUsageStatus = 'RESERVED' | 'REDEEMED' | 'RELEASED';
export const USAGE_STATUSES: { value: CouponUsageStatus; label: string }[] = [
  { value: 'RESERVED', label: 'Reserved' },
  { value: 'REDEEMED', label: 'Redeemed' },
  { value: 'RELEASED', label: 'Released' },
];

export type CouponUsage = {
  id: string;
  orderId: string;
  orderNumber: string;
  /** `email` is masked ("a***@example.com") unless the viewer has `customers.view`. */
  customer: { id: string; name: string; email: string };
  status: CouponUsageStatus;
  discountAmount: Money;
  reservedAt: string | null;
  redeemedAt: string | null;
  releasedAt: string | null;
};

export type CouponUsageSummary = {
  redeemed: number;
  reserved: number;
  released: number;
  /** Sum of the redeemed rows only. */
  totalDiscount: Money;
};

export const COUPON_VALIDITY_FILTERS = [
  { value: 'active', label: 'Running now' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'expired', label: 'Expired' },
] as const;

// Promotions ------------------------------------------------------------------------------------

export type PromotionStatus = 'DRAFT' | 'SCHEDULED' | 'ACTIVE' | 'PAUSED' | 'EXPIRED';
export const PROMOTION_STATUSES: { value: PromotionStatus; label: string }[] = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'SCHEDULED', label: 'Scheduled' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'PAUSED', label: 'Paused' },
  { value: 'EXPIRED', label: 'Expired' },
];

export type TargetKind = 'PRODUCT' | 'CATEGORY' | 'BRAND' | 'COLLECTION';
export type PromotionScope = TargetKind;
export const PROMOTION_SCOPES: { value: PromotionScope; label: string }[] = [
  { value: 'PRODUCT', label: 'Products' },
  { value: 'CATEGORY', label: 'Categories' },
  { value: 'BRAND', label: 'Brands' },
  { value: 'COLLECTION', label: 'Collections' },
];

export type Promotion = {
  id: string;
  name: string;
  /** The badge shoppers see; the API uses the name. */
  label: string;
  scope: PromotionScope;
  targetIds: string[];
  /** CATEGORY scope only; null otherwise. */
  includeDescendants: boolean | null;
  discountType: DiscountType;
  discountValue: Money;
  maxDiscountAmount: Money | null;
  startsAt: string | null;
  endsAt: string | null;
  /** Effective status for now (dates applied); `storedStatus` is the saved value. */
  status: PromotionStatus;
  storedStatus: PromotionStatus;
  /** 1–100; the lower number wins a tie. */
  priority: number;
  createdAt: string;
  updatedAt: string;
};

/** `POST /admin/promotions` body (promotions.schemas.ts `CreatePromotionBody`, strict). */
export type PromotionBody = {
  name: string;
  scope: PromotionScope;
  targetIds: string[];
  includeDescendants?: boolean;
  discountType: DiscountType;
  discountValue: string;
  maxDiscountAmount: string | null;
  startsAt: string;
  endsAt: string;
  priority?: number;
  status?: 'DRAFT' | 'SCHEDULED';
};

export type Deleted = { id: string; deleted: true };
