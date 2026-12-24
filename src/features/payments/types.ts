/**
 * Admin payment and refund shapes — ecommerce-api `modules/payments` (payments.mapper.ts
 * `toAdminPaymentItem`, `toAdminPaymentDetail`; payments.schemas.ts) and `modules/refunds`
 * (refunds.service.ts `toRefundListItem`, `toRefundDetail`; refunds.schemas.ts). Money is a 2-dp
 * rupee string, dates are ISO UTC. The API returns no card, UPI or bank details at all.
 */
import type { PaymentMethod, PaymentStatus } from '@/features/orders';
import type { Money } from '@/types/api';

export const PAGE_SIZE = 25;

/** `AdminPaymentListQuery.status`. */
export const PAYMENT_STATUSES = [
  'PENDING',
  'AUTHORIZED',
  'CAPTURED',
  'FAILED',
  'CANCELLED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
] as const satisfies readonly PaymentStatus[];

export const PAYMENT_METHODS = ['ONLINE', 'COD'] as const satisfies readonly PaymentMethod[];

/** Prisma `PaymentTxnType`. */
export const TXN_TYPES = [
  'CREATE_ORDER',
  'AUTHORIZE',
  'CAPTURE',
  'FAIL',
  'REFUND',
  'WEBHOOK',
] as const;

export type PaymentListQuery = {
  page: number;
  q?: string;
  status?: PaymentStatus;
  method?: PaymentMethod;
  from?: string;
  to?: string;
};

export type PaymentListItem = {
  id: string;
  orderId: string;
  orderNumber: string;
  attemptNo: number;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: Money;
  refundedAmount: Money;
  provider: string | null;
  providerPaymentId: string | null;
  capturedAt: string | null;
  createdAt: string;
};

export type PaymentTransaction = {
  id: string;
  type: string;
  status: string | null;
  amount: Money | null;
  providerRef: string | null;
  providerEventId: string | null;
  signatureVerified: boolean;
  errorCode: string | null;
  createdAt: string;
};

export type PaymentDetail = {
  id: string;
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  orderGrandTotal: Money;
  attemptNo: number;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: Money;
  refundedAmount: Money;
  currency: string;
  provider: string | null;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  instrumentType: string | null;
  failureCode: string | null;
  failureReason: string | null;
  capturedAt: string | null;
  failedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  transactions: PaymentTransaction[];
};

/** Prisma `RefundStatus`. */
export const REFUND_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

/** Prisma `RefundMethod`. STORE_CREDIT exists but the API refuses it (OQ-13). */
export const REFUND_METHODS = ['ORIGINAL_PAYMENT_METHOD', 'BANK_TRANSFER', 'STORE_CREDIT'] as const;
export type RefundMethod = (typeof REFUND_METHODS)[number];

/** The methods a new refund may use. */
export const CREATE_METHODS = ['ORIGINAL_PAYMENT_METHOD', 'BANK_TRANSFER'] as const;
export type CreateMethod = (typeof CREATE_METHODS)[number];

export type RequesterType = 'CUSTOMER' | 'STAFF' | 'SYSTEM' | 'WEBHOOK';

/** `refunds.service.ts MAX_REFUND_RETRIES`. */
export const MAX_REFUND_RETRIES = 5;

export type RefundListQuery = {
  page: number;
  q?: string;
  /** One status (the API also takes a comma list). */
  status?: RefundStatus;
  method?: RefundMethod;
  orderId?: string;
  from?: string;
  to?: string;
};

export type RefundListItem = {
  id: string;
  refundNumber: string;
  orderId: string;
  orderNumber: string;
  status: RefundStatus;
  method: RefundMethod;
  amount: Money;
  reasonCode: string;
  requestedByType: RequesterType;
  createdAt: string;
  completedAt: string | null;
};

export type RefundLine = {
  orderItemId: string;
  sku: string;
  productName: string;
  variantName: string | null;
  quantity: number;
  amount: Money;
  taxableValue: Money;
  taxAmount: Money;
  restock: boolean;
};

export type RefundDetail = {
  id: string;
  refundNumber: string;
  orderId: string;
  orderNumber: string;
  paymentId: string | null;
  status: RefundStatus;
  method: RefundMethod;
  amount: Money;
  itemsAmount: Money;
  shippingRefund: Money;
  taxableValue: Money;
  taxAmount: Money;
  restock: boolean;
  items: RefundLine[];
  reason: { code: string; text: string | null };
  requestedBy: { type: RequesterType; id: string | null };
  approvedBy: { id: string | null; at: string } | null;
  rejectedBy: { id: string | null; at: string; reason: string | null } | null;
  providerRefundId: string | null;
  payoutReference: string | null;
  retryCount: number;
  failureReason: string | null;
  creditNote: { id: string; number: string; issuedAt: string } | null;
  timeline: { status: RefundStatus; at: string }[];
  createdAt: string;
};

/** `CreateRefundBody` (strict). Leaving `items` out refunds everything still refundable. */
export type CreateRefundBody = {
  orderId: string;
  items?: { orderItemId: string; quantity: number; restock: boolean }[];
  shippingRefund?: Money;
  /** The amount the staff member confirmed; the API answers 422 AMOUNT_MISMATCH if it differs. */
  amount?: Money;
  method?: CreateMethod;
  reasonCode: string;
  reason: string;
};

export type ApproveRefundBody = { note?: string };
export type RetryRefundBody = { note?: string };
export type CompleteRefundBody = { utr: string; transferredAt: string; note?: string };
