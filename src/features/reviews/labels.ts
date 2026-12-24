import type { BadgeTone } from '@/components/ui/Badge';
import { isApiError } from '@/lib/apiClient';

import type { ReviewStatus, ReviewView } from './types';

export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

export const REVIEW_STATUS_TONES: Record<ReviewStatus, BadgeTone> = {
  PENDING: 'warn',
  APPROVED: 'ok',
  REJECTED: 'muted',
};

export const REVIEW_VIEW_LABELS: Record<ReviewView, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  ALL: 'All',
};

/** The moves the API allows (reviews.service.ts `approve` / `reject`). */
export const canApproveFrom = (status: ReviewStatus): boolean =>
  status === 'PENDING' || status === 'REJECTED';
export const canRejectFrom = (status: ReviewStatus): boolean =>
  status === 'PENDING' || status === 'APPROVED';

/** 409 `INVALID_STATE_TRANSITION`: another moderator got there first. */
export const isStaleReview = (error: unknown): boolean => isApiError(error) && error.status === 409;

export const ratingText = (rating: number): string => `Rated ${rating} out of 5`;

/** A message at the top of the list after an action. */
export type ReviewNotice = { tone: 'success' | 'error'; text: string } | null;

export const STALE_MESSAGE =
  'This review changed meanwhile. The list is up to date now; check it and try again.';
export const GONE_MESSAGE = 'This review was deleted meanwhile.';
