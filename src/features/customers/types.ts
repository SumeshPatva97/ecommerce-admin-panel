/**
 * Admin customer shapes, as ecommerce-api `modules/customers` answers them
 * (customers.service.ts `list` / `get` / `setStatus`, customers.schemas.ts). The API sends
 * contact details in full and masks nothing for staff with `customers.view`.
 */
import type { OrderStatus, PaymentStatus } from '@/features/orders';
import type { Money } from '@/types/api';

export const CUSTOMER_STATUSES = [
  'PENDING_VERIFICATION',
  'ACTIVE',
  'SUSPENDED',
  'DISABLED',
] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

/** The statuses `PATCH /admin/customers/:customerId/status` takes. */
export const STATUS_TARGETS = ['ACTIVE', 'SUSPENDED', 'DISABLED'] as const;
export type StatusTarget = (typeof STATUS_TARGETS)[number];

export const CUSTOMER_SORTS = ['-createdAt', 'createdAt', '-totalSpent', '-orderCount'] as const;
export type CustomerSort = (typeof CUSTOMER_SORTS)[number];

/** Admin lists are 25 a page (core/http/pagination.ts `PAGE_LIMITS.adminList`). */
export const CUSTOMER_PAGE_SIZE = 25;

export type CustomerListQuery = {
  page: number;
  q?: string;
  status?: CustomerStatus;
  /** Registered from / to, YYYY-MM-DD read as an India day. */
  from?: string;
  to?: string;
  minOrders?: string;
  sort?: CustomerSort;
};

export type CustomerListItem = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: CustomerStatus;
  emailVerified: boolean;
  /** Placed orders that are not cancelled, failed or returned. */
  orderCount: number;
  totalSpent: Money;
  lastOrderAt: string | null;
  createdAt: string;
};

export type CustomerAddress = {
  id: string;
  label: string | null;
  fullName: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  district: string | null;
  stateCode: string;
  postalCode: string;
  countryCode: string;
  companyName: string | null;
  gstin: string | null;
  isDefault: boolean;
  createdAt: string;
};

export type CustomerRecentOrder = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  itemCount: number;
  grandTotal: Money;
  placedAt: string;
};

export type NotificationChannel = 'EMAIL' | 'WHATSAPP' | 'SMS' | 'IN_APP';
export type NotificationCategory = 'TRANSACTIONAL' | 'MARKETING' | 'STAFF_ALERTS';

export type NotificationPreference = {
  channel: NotificationChannel;
  category: NotificationCategory;
  isOptedIn: boolean;
  optedOutAt: string | null;
};

export type CustomerConsent = {
  channel: NotificationChannel;
  category: NotificationCategory;
  source: string | null;
  textVersion: string | null;
  consentedAt: string | null;
};

export type CustomerDetail = {
  id: string;
  name: string;
  firstName: string;
  lastName: string | null;
  email: string;
  phone: string | null;
  status: CustomerStatus;
  emailVerified: boolean;
  phoneVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  anonymizedAt: string | null;
  addresses: CustomerAddress[];
  orderSummary: {
    orderCount: number;
    totalSpent: Money;
    lastOrderAt: string | null;
    /** The 10 latest orders of any status, newest first. */
    recentOrders: CustomerRecentOrder[];
  };
  reviewCount: number;
  notificationPreferences: NotificationPreference[];
  consents: CustomerConsent[];
};

export type SetStatusBody = { status: StatusTarget; reason: string };
export type SetStatusResult = { id: string; status: StatusTarget; sessionsRevoked: number };
