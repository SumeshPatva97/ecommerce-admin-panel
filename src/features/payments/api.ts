/**
 * `/admin/payments` (ecommerce-api payments.routes.ts, read only) and `/admin/refunds`
 * (refunds.routes.ts). Re-authentication: approve, retry and complete ask for it (R-15); create
 * and reject do not today, but the screens send every change through `withReauth` anyway.
 *
 * Idempotency: create, approve, retry and complete need an `Idempotency-Key`. The API stores the
 * answer under the key (a 4xx too) and replays it, so the key must be new for each attempt the
 * staff member makes, and is reused only when `withReauth` repeats the same attempt (the
 * re-authentication check runs before the idempotency step, so the refused try stores nothing).
 */
import { api } from '@/lib/apiClient';
import type { PageMeta } from '@/types/api';

import type {
  ApproveRefundBody,
  CompleteRefundBody,
  CreateRefundBody,
  PaymentDetail,
  PaymentListItem,
  PaymentListQuery,
  RefundDetail,
  RefundListItem,
  RefundListQuery,
  RetryRefundBody,
} from './types';
import { PAGE_SIZE } from './types';

export async function listPayments(query: PaymentListQuery, signal?: AbortSignal) {
  const result = await api.get<PaymentListItem[], PageMeta>('/admin/payments', {
    params: { ...query, limit: PAGE_SIZE },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

export async function getPayment(paymentId: string, signal?: AbortSignal): Promise<PaymentDetail> {
  return (await api.get<PaymentDetail>(`/admin/payments/${paymentId}`, { signal })).data;
}

export async function listRefunds(query: RefundListQuery, signal?: AbortSignal) {
  const result = await api.get<RefundListItem[], PageMeta>('/admin/refunds', {
    params: { ...query, limit: PAGE_SIZE },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

export async function getRefund(refundId: string, signal?: AbortSignal): Promise<RefundDetail> {
  return (await api.get<RefundDetail>(`/admin/refunds/${refundId}`, { signal })).data;
}

/** Creates a REQUESTED refund (201 with the whole refund). Another person approves it. */
export async function createRefund(
  body: CreateRefundBody,
  idempotencyKey: string,
): Promise<RefundDetail> {
  return (await api.post<RefundDetail>('/admin/refunds', body, { idempotencyKey })).data;
}

/** REQUESTED → APPROVED (a gateway refund moves on to PROCESSING and is sent at once). */
export async function approveRefund(
  refundId: string,
  body: ApproveRefundBody,
  idempotencyKey: string,
): Promise<RefundDetail> {
  return (
    await api.post<RefundDetail>(`/admin/refunds/${refundId}/approve`, body, { idempotencyKey })
  ).data;
}

/** REQUESTED → REJECTED; the reason goes to the customer. No idempotency key on this route. */
export async function rejectRefund(refundId: string, reason: string): Promise<RefundDetail> {
  return (await api.post<RefundDetail>(`/admin/refunds/${refundId}/reject`, { reason })).data;
}

/** FAILED → PROCESSING, at most five times. */
export async function retryRefund(
  refundId: string,
  body: RetryRefundBody,
  idempotencyKey: string,
): Promise<RefundDetail> {
  return (
    await api.post<RefundDetail>(`/admin/refunds/${refundId}/retry`, body, { idempotencyKey })
  ).data;
}

/** Records a payout made outside the system (UTR); it sends no money itself. */
export async function completeRefund(
  refundId: string,
  body: CompleteRefundBody,
  idempotencyKey: string,
): Promise<RefundDetail> {
  return (
    await api.post<RefundDetail>(`/admin/refunds/${refundId}/complete`, body, { idempotencyKey })
  ).data;
}
