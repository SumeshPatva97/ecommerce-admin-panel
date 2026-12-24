/**
 * Shapes of `/admin/reviews` (ecommerce-api reviews.service.ts `AdminReviewDto`,
 * reviews.schemas.ts `AdminReviewsQuery`, `RejectReviewBody`). Text + rating only (OQ-31, D-21).
 */

export const REVIEW_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/** The list filter also accepts `ALL`; the API's default is `PENDING`. */
export const REVIEW_VIEWS = ['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const;
export type ReviewView = (typeof REVIEW_VIEWS)[number];

export type AdminReview = {
  id: string;
  product: { id: string; name: string; slug: string };
  customer: { id: string; name: string; email: string };
  orderNumber: string;
  variantName: string | null;
  rating: number;
  /** Plain text (HTML stripped by the API); always rendered as text. */
  title: string | null;
  body: string | null;
  status: ReviewStatus;
  isVerifiedPurchase: true;
  moderatedAt: string | null;
  moderatedById: string | null;
  createdAt: string;
};

export type ReviewListQuery = {
  page: number;
  status: ReviewView;
  rating?: number;
  productId?: string;
  q?: string;
  from?: string;
  to?: string;
};

export type RejectBody = { reason: string; shareWithCustomer: boolean };

export const REVIEW_PAGE_SIZE = 25;
