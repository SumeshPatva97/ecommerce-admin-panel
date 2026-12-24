import { isApiError } from '@/lib/apiClient';

import { MAX_REFUND_RETRIES, type RefundDetail } from './types';

export type Viewer = { id: string | null; isSuperadmin: boolean };

export type RefundActions = {
  /** Approve is offered (REQUESTED, `refunds.approve`, not blocked by maker-checker). */
  canApprove: boolean;
  /** The viewer requested this refund and is not a Superadmin: someone else must approve. */
  selfBlocked: boolean;
  /** A Superadmin approving their own request must give a justification note. */
  needsJustification: boolean;
  canReject: boolean;
  canRetry: boolean;
  /** FAILED but out of retries: finance takes over. */
  retryLimitReached: boolean;
  canComplete: boolean;
};

/** Did this staff member request the refund (refunds.service.ts `ownRequest`)? */
export const isOwnRequest = (refund: RefundDetail, viewer: Viewer): boolean =>
  viewer.id !== null && refund.requestedBy.type === 'STAFF' && refund.requestedBy.id === viewer.id;

/**
 * What the viewer may do with the refund now: the states each route accepts
 * (refunds.service.ts) and only with the permission each route checks.
 */
export function refundActions(
  refund: RefundDetail,
  check: (perm: string) => boolean,
  viewer: Viewer,
): RefundActions {
  const requested = refund.status === 'REQUESTED';
  const own = isOwnRequest(refund, viewer);
  const mayApprove = requested && check('refunds.approve');
  const failed = refund.status === 'FAILED';
  const completable =
    refund.method === 'BANK_TRANSFER'
      ? refund.status === 'APPROVED' || refund.status === 'PROCESSING'
      : refund.status === 'PROCESSING';
  return {
    canApprove: mayApprove && (!own || viewer.isSuperadmin),
    selfBlocked: mayApprove && own && !viewer.isSuperadmin,
    needsJustification: mayApprove && own && viewer.isSuperadmin,
    canReject: mayApprove,
    canRetry: failed && check('refunds.update') && refund.retryCount < MAX_REFUND_RETRIES,
    retryLimitReached: failed && check('refunds.update') && refund.retryCount >= MAX_REFUND_RETRIES,
    canComplete: completable && check('refunds.update'),
  };
}

/** 409 `INVALID_STATE_TRANSITION`: someone moved the refund after it was loaded. */
export const isStaleState = (error: unknown): boolean =>
  isApiError(error) && error.status === 409 && error.code === 'INVALID_STATE_TRANSITION';

export const STALE_MESSAGE =
  'This refund changed meanwhile. The latest version is loaded now; check it and try again.';

/** The code of the first detail of an API error (e.g. AMOUNT_MISMATCH, SELF_APPROVAL). */
export function detailCode(error: unknown): string | undefined {
  return isApiError(error) ? error.details[0]?.code : undefined;
}

/**
 * The amount the API worked out when it refused a refund with 422 `AMOUNT_MISMATCH`
 * (`details[0].meta.computed`). The client's detail type has no `meta`, so it is read defensively.
 */
export function computedAmount(error: unknown): string | null {
  if (!isApiError(error) || error.code !== 'VALIDATION_ERROR') return null;
  const detail = error.details.find((d) => d.code === 'AMOUNT_MISMATCH') as
    { meta?: { computed?: unknown } } | undefined;
  const computed = detail?.meta?.computed;
  return typeof computed === 'string' && /^\d+\.\d{2}$/.test(computed) ? computed : null;
}
