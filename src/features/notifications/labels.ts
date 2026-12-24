import type { BadgeTone } from '@/components/ui/Badge';

import type {
  ApprovalStatus,
  NotificationChannel,
  NotificationEvent,
  NotificationLog,
  NotificationStatus,
  TemplateStatus,
} from './types';

export const EVENT_LABELS: Record<NotificationEvent, string> = {
  USER_REGISTERED: 'Account created',
  VERIFICATION_REQUESTED: 'Email verification',
  PASSWORD_RESET_REQUESTED: 'Password reset',
  PASSWORD_CHANGED: 'Password changed',
  ORDER_PLACED: 'Order placed',
  ORDER_CONFIRMED: 'Order confirmed',
  PAYMENT_SUCCEEDED: 'Payment received',
  PAYMENT_FAILED: 'Payment failed',
  INVOICE_AVAILABLE: 'Invoice ready',
  ORDER_PROCESSING: 'Order processing',
  ORDER_SHIPPED: 'Order shipped',
  ORDER_OUT_FOR_DELIVERY: 'Out for delivery',
  ORDER_DELIVERED: 'Order delivered',
  ORDER_CANCELLED: 'Order cancelled',
  REFUND_INITIATED: 'Refund started',
  REFUND_COMPLETED: 'Refund completed',
  LOW_STOCK_ALERT: 'Low stock alert (staff)',
  STAFF_INVITED: 'Staff invitation',
  CANCELLATION_REQUESTED: 'Cancellation requested',
  CANCELLATION_REJECTED: 'Cancellation rejected',
  REFUND_REJECTED: 'Refund rejected',
  SECURITY_ALERT: 'Security alert',
};

export const CHANNEL_LABELS: Record<NotificationChannel, string> = {
  EMAIL: 'Email',
  WHATSAPP: 'WhatsApp',
  SMS: 'SMS',
  IN_APP: 'In the app',
};

export const STATUS_LABELS: Record<NotificationStatus, string> = {
  QUEUED: 'Queued',
  SENDING: 'Sending',
  SENT: 'Sent',
  DELIVERED: 'Delivered',
  READ: 'Read',
  FAILED: 'Failed',
  SKIPPED: 'Skipped',
};

export const STATUS_TONES: Record<NotificationStatus, BadgeTone> = {
  QUEUED: 'muted',
  SENDING: 'info',
  SENT: 'info',
  DELIVERED: 'ok',
  READ: 'ok',
  FAILED: 'danger',
  SKIPPED: 'warn',
};

export const TEMPLATE_STATUS_LABELS: Record<TemplateStatus, string> = {
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
};

export const APPROVAL_LABELS: Record<ApprovalStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  PAUSED: 'Paused',
};

/** Rows of the attempt timeline (`notification_logs.log_type`); unknown types show as sent. */
export const ATTEMPT_TYPE_LABELS: Record<string, string> = {
  SEND_ATTEMPT: 'Send attempt',
  SKIPPED: 'Skipped',
  FALLBACK: 'Fallback',
  RESEND: 'Resend',
  CALLBACK: 'Provider update',
};

export const eventLabel = (event: string): string =>
  EVENT_LABELS[event as NotificationEvent] ?? event;
export const channelLabel = (channel: string): string =>
  CHANNEL_LABELS[channel as NotificationChannel] ?? channel;
export const approvalLabel = (status: string | null): string =>
  status === null ? 'Not set' : (APPROVAL_LABELS[status as ApprovalStatus] ?? status);

/**
 * Events the API never lets staff resend (notifications.catalog.ts): single-use links and codes
 * (customers ask for a fresh one) and the staff-only low-stock alert, which is not transactional.
 */
export const NOT_RESENDABLE: ReadonlySet<NotificationEvent> = new Set([
  'VERIFICATION_REQUESTED',
  'PASSWORD_RESET_REQUESTED',
  'STAFF_INVITED',
  'LOW_STOCK_ALERT',
]);

/** Events sent to staff, whose recipient is not a customer. */
export const STAFF_EVENTS: ReadonlySet<NotificationEvent> = new Set([
  'LOW_STOCK_ALERT',
  'STAFF_INVITED',
]);

/** Whether the screen offers a resend; the API checks again (and checks consent too). */
export function canResend(log: NotificationLog): boolean {
  return (log.status === 'FAILED' || log.status === 'SENT') && !NOT_RESENDABLE.has(log.event);
}
