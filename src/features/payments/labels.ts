import type { BadgeTone } from '@/components/ui/Badge';

import type { RefundMethod, RefundStatus, RequesterType } from './types';

export const REFUND_STATUS_LABELS: Record<RefundStatus, string> = {
  REQUESTED: 'Requested',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  PROCESSING: 'Processing',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
};

export const REFUND_STATUS_TONES: Record<RefundStatus, BadgeTone> = {
  REQUESTED: 'warn',
  APPROVED: 'info',
  REJECTED: 'muted',
  PROCESSING: 'info',
  COMPLETED: 'ok',
  FAILED: 'danger',
};

export const REFUND_METHOD_LABELS: Record<RefundMethod, string> = {
  ORIGINAL_PAYMENT_METHOD: 'Original payment method',
  BANK_TRANSFER: 'Bank transfer',
  STORE_CREDIT: 'Store credit',
};

export const REQUESTER_LABELS: Record<RequesterType, string> = {
  CUSTOMER: 'Customer',
  STAFF: 'Staff',
  SYSTEM: 'System',
  WEBHOOK: 'Payment gateway',
};

export const TXN_TYPE_LABELS: Record<string, string> = {
  CREATE_ORDER: 'Gateway order created',
  AUTHORIZE: 'Authorised',
  CAPTURE: 'Captured',
  FAIL: 'Failed',
  REFUND: 'Refund',
  WEBHOOK: 'Gateway message',
};

/**
 * Reason codes offered when creating a refund. The API takes any UPPER_SNAKE_CASE code (no fixed
 * list, API_DOCUMENTATION §4.11), so these are the screen's own choices.
 */
export const REFUND_REASONS: { code: string; label: string }[] = [
  { code: 'CUSTOMER_REQUEST', label: 'Customer asked' },
  { code: 'DAMAGED_ITEM', label: 'Item damaged' },
  { code: 'WRONG_ITEM', label: 'Wrong item sent' },
  { code: 'NOT_DELIVERED', label: 'Not delivered' },
  { code: 'PRICE_ADJUSTMENT', label: 'Price adjustment' },
  { code: 'GOODWILL', label: 'Goodwill' },
  { code: 'OTHER', label: 'Other' },
];

/** "DAMAGED_ITEM" → "Item damaged" for the screen's own codes, else "Damaged item". */
export function reasonLabel(code: string): string {
  return REFUND_REASONS.find((r) => r.code === code)?.label ?? words(code);
}

/** Quick views of the refund list (ADMIN_SITEMAP.md §5 Refunds: status chips). */
export const REFUND_VIEWS: { label: string; status: RefundStatus | '' }[] = [
  { label: 'All', status: '' },
  { label: 'To approve', status: 'REQUESTED' },
  { label: 'Approved', status: 'APPROVED' },
  { label: 'Processing', status: 'PROCESSING' },
  { label: 'Failed', status: 'FAILED' },
  { label: 'Completed', status: 'COMPLETED' },
  { label: 'Rejected', status: 'REJECTED' },
];

/** "RTO_INITIATED" → "Rto initiated": for codes the screen has no label for. */
export const words = (code: string): string =>
  code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ');
