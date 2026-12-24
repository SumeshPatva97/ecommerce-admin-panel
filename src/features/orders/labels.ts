import type { BadgeTone } from '@/components/ui/Badge';

import type {
  ActorType,
  CancelReason,
  CancelRefundMethod,
  InvoiceType,
  OrderSort,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  StatusTarget,
} from './types';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'Awaiting payment',
  PAYMENT_FAILED: 'Payment failed',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Processing',
  PACKED: 'Packed',
  SHIPPED: 'Shipped',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLATION_REQUESTED: 'Cancellation requested',
  CANCELLED: 'Cancelled',
  RETURN_REQUESTED: 'Return requested',
  RETURNED: 'Returned',
};

export const ORDER_STATUS_TONES: Record<OrderStatus, BadgeTone> = {
  PENDING_PAYMENT: 'muted',
  PAYMENT_FAILED: 'danger',
  CONFIRMED: 'info',
  PROCESSING: 'info',
  PACKED: 'info',
  SHIPPED: 'info',
  OUT_FOR_DELIVERY: 'info',
  DELIVERED: 'ok',
  CANCELLATION_REQUESTED: 'warn',
  CANCELLED: 'muted',
  RETURN_REQUESTED: 'warn',
  RETURNED: 'muted',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: 'Pending',
  AUTHORIZED: 'Authorised',
  CAPTURED: 'Paid',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
  PARTIALLY_REFUNDED: 'Partly refunded',
  REFUNDED: 'Refunded',
};

export const PAYMENT_STATUS_TONES: Record<PaymentStatus, BadgeTone> = {
  PENDING: 'muted',
  AUTHORIZED: 'info',
  CAPTURED: 'ok',
  FAILED: 'danger',
  CANCELLED: 'muted',
  PARTIALLY_REFUNDED: 'warn',
  REFUNDED: 'warn',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  ONLINE: 'Online',
  COD: 'Cash on delivery',
};

export const SORT_LABELS: Record<OrderSort, string> = {
  '-placedAt': 'Newest first',
  placedAt: 'Oldest first',
  '-grandTotal': 'Highest total',
};

export const CANCEL_REASON_LABELS: Record<CancelReason, string> = {
  OUT_OF_STOCK: 'Out of stock',
  CUSTOMER_REQUEST: 'Customer asked',
  SUSPECTED_FRAUD: 'Suspected fraud',
  ADDRESS_UNSERVICEABLE: 'Address not serviceable',
  PAYMENT_ISSUE: 'Payment issue',
  OTHER: 'Other',
};

export const REFUND_METHOD_LABELS: Record<CancelRefundMethod, string> = {
  ORIGINAL_PAYMENT_METHOD: 'Original payment method',
  BANK_TRANSFER: 'Bank transfer',
};

export const INVOICE_TYPE_LABELS: Record<InvoiceType, string> = {
  TAX_INVOICE: 'Tax invoice',
  CREDIT_NOTE: 'Credit note',
};

export const ACTOR_LABELS: Record<ActorType, string> = {
  CUSTOMER: 'Customer',
  STAFF: 'Staff',
  SYSTEM: 'System',
  WEBHOOK: 'Payment gateway',
};

/** Quick views of the list (ADMIN_SITEMAP.md §5 Orders). `status` is the API filter. */
export const ORDER_VIEWS: { id: string; label: string; status: string }[] = [
  { id: 'all', label: 'All', status: '' },
  { id: 'to-process', label: 'To process', status: 'CONFIRMED' },
  { id: 'cancellations', label: 'Cancellation requests', status: 'CANCELLATION_REQUESTED' },
  { id: 'packed', label: 'Packed', status: 'PACKED' },
  { id: 'shipped', label: 'Shipped', status: 'SHIPPED' },
  { id: 'delivered', label: 'Delivered', status: 'DELIVERED' },
  { id: 'cancelled', label: 'Cancelled', status: 'CANCELLED' },
  { id: 'payment-issues', label: 'Payment issues', status: 'PAYMENT_FAILED' },
];

/** The status buttons of the order page and what each one does. */
export const STATUS_ACTIONS: Record<StatusTarget, { label: string; consequences: string[] }> = {
  PROCESSING: {
    label: 'Mark processing',
    consequences: ['The order moves to Processing.', 'The customer gets a message.'],
  },
  PACKED: {
    label: 'Mark packed',
    consequences: ['The order moves to Packed.'],
  },
  SHIPPED: {
    label: 'Mark shipped',
    consequences: [
      'The order moves to Shipped.',
      'The tax invoice is issued now.',
      'The customer gets a message with tracking details.',
    ],
  },
  OUT_FOR_DELIVERY: {
    label: 'Mark out for delivery',
    consequences: ['The order moves to Out for delivery.', 'The customer gets a message.'],
  },
  DELIVERED: {
    label: 'Mark delivered',
    consequences: [
      'The order moves to Delivered and today is kept as the delivery date.',
      'The customer gets a message.',
    ],
  },
};

/** "RTO_INITIATED" → "Rto initiated": for codes the screen has no label for. */
export const words = (code: string): string =>
  code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ');
