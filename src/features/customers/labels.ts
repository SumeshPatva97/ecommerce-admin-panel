import type { BadgeTone } from '@/components/ui/Badge';

import {
  STATUS_TARGETS,
  type CustomerSort,
  type CustomerStatus,
  type NotificationCategory,
  type NotificationChannel,
  type StatusTarget,
} from './types';

export const CUSTOMER_STATUS_LABELS: Record<CustomerStatus, string> = {
  PENDING_VERIFICATION: 'Unverified',
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  DISABLED: 'Disabled',
};

export const CUSTOMER_STATUS_TONES: Record<CustomerStatus, BadgeTone> = {
  PENDING_VERIFICATION: 'muted',
  ACTIVE: 'ok',
  SUSPENDED: 'warn',
  DISABLED: 'danger',
};

export const CUSTOMER_SORT_LABELS: Record<CustomerSort, string> = {
  '-createdAt': 'Newest first',
  createdAt: 'Oldest first',
  '-totalSpent': 'Highest spend',
  '-orderCount': 'Most orders',
};

export const CHANNEL_LABELS: Record<NotificationChannel, string> = {
  EMAIL: 'Email',
  WHATSAPP: 'WhatsApp',
  SMS: 'SMS',
  IN_APP: 'In the app',
};

export const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  TRANSACTIONAL: 'Order updates',
  MARKETING: 'Offers and news',
  STAFF_ALERTS: 'Staff alerts',
};

type StatusAction = {
  label: string;
  done: string;
  consequences: string[];
  danger: boolean;
};

/** What each status change does (customers.service.ts `setStatus`, credentials.ts sign-in). */
export const STATUS_ACTIONS: Record<StatusTarget, StatusAction> = {
  ACTIVE: {
    label: 'Reactivate account',
    done: 'Account reactivated.',
    consequences: ['The customer can sign in and place orders again.'],
    danger: false,
  },
  SUSPENDED: {
    label: 'Suspend account',
    done: 'Account suspended.',
    consequences: [
      'The customer is signed out on every device.',
      'They cannot sign in until the account is reactivated.',
      'Their orders are not changed.',
    ],
    danger: true,
  },
  DISABLED: {
    label: 'Disable account',
    done: 'Account disabled.',
    consequences: [
      'The customer is signed out on every device and cannot sign in.',
      'Use this for an account that should stay closed. It can still be reactivated later.',
      'Their orders are not changed.',
    ],
    danger: true,
  },
};

/**
 * The changes the API accepts from `status`: never the same status, and an unverified account
 * becomes active only when the customer verifies their email.
 */
export function statusTargets(status: CustomerStatus): StatusTarget[] {
  return STATUS_TARGETS.filter(
    (to) => to !== status && !(status === 'PENDING_VERIFICATION' && to === 'ACTIVE'),
  );
}
