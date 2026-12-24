/**
 * Shapes of `/admin/notifications/*` (ecommerce-api notifications.admin.ts `toLogDto`,
 * notifications.templates.ts `toTemplateDto`, notifications.schemas.ts). Enum values follow the
 * Prisma schema (`NotificationChannel`, `NotificationStatus`, `NotificationEvent`).
 */

export const NOTIFICATION_EVENTS = [
  'USER_REGISTERED',
  'VERIFICATION_REQUESTED',
  'PASSWORD_RESET_REQUESTED',
  'PASSWORD_CHANGED',
  'ORDER_PLACED',
  'ORDER_CONFIRMED',
  'PAYMENT_SUCCEEDED',
  'PAYMENT_FAILED',
  'INVOICE_AVAILABLE',
  'ORDER_PROCESSING',
  'ORDER_SHIPPED',
  'ORDER_OUT_FOR_DELIVERY',
  'ORDER_DELIVERED',
  'ORDER_CANCELLED',
  'REFUND_INITIATED',
  'REFUND_COMPLETED',
  'LOW_STOCK_ALERT',
  'STAFF_INVITED',
  'CANCELLATION_REQUESTED',
  'CANCELLATION_REJECTED',
  'REFUND_REJECTED',
  'SECURITY_ALERT',
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

export const NOTIFICATION_CHANNELS = ['EMAIL', 'WHATSAPP', 'SMS', 'IN_APP'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/** Channels with a provider today; a resend may switch between them. */
export const SENDABLE_CHANNELS = ['EMAIL', 'WHATSAPP'] as const;
export type SendableChannel = (typeof SENDABLE_CHANNELS)[number];

export const NOTIFICATION_STATUSES = [
  'QUEUED',
  'SENDING',
  'SENT',
  'DELIVERED',
  'READ',
  'FAILED',
  'SKIPPED',
] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const APPROVAL_STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PAUSED'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const TEMPLATE_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type TemplateStatus = (typeof TEMPLATE_STATUSES)[number];

export type TemplateVariant = {
  subject?: string;
  body?: string;
  whatsappTemplateName?: string;
  order?: string[];
};

export type NotificationTemplate = {
  id: string;
  event: NotificationEvent;
  channel: NotificationChannel;
  locale: string;
  name: string;
  subject: string | null;
  /** Email: sanitised HTML with `{{name}}` placeholders. WhatsApp: the approved text (read-only). */
  bodyTemplate: string | null;
  providerTemplateName: string | null;
  whatsappLanguage: string | null;
  approvalStatus: string | null;
  /** Placeholders this event allows. */
  variables: string[];
  /** WhatsApp parameter order (`{{1}}`, `{{2}}`, …). */
  variableOrder: string[];
  variants: Record<string, TemplateVariant>;
  version: number;
  status: TemplateStatus;
  updatedAt: string;
};

/** `PATCH /admin/notifications/templates/:templateId` — only the changed fields. */
export type UpdateTemplateBody = {
  name?: string;
  subject?: string;
  bodyTemplate?: string;
  providerTemplateName?: string;
  whatsappLanguage?: string;
  approvalStatus?: ApprovalStatus;
  variableOrder?: string[];
  status?: TemplateStatus;
};

export type TemplateListQuery = {
  page: number;
  event?: NotificationEvent;
  channel?: NotificationChannel;
};

export type NotificationAttempt = {
  attemptNo: number;
  type: string;
  status: NotificationStatus;
  providerStatus: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  at: string;
};

export type NotificationLog = {
  id: string;
  event: NotificationEvent;
  channel: NotificationChannel;
  /** Masked by the API (`a***@example.com`, `+91******3210`). */
  recipient: string;
  recipientUserId: string | null;
  entity: { type: string | null; id: string | null };
  status: NotificationStatus;
  attemptCount: number;
  nextAttemptAt: string | null;
  providerMessageId: string | null;
  resendOfId: string | null;
  lastError: { code: string | null; message: string | null } | null;
  attempts: NotificationAttempt[];
  createdAt: string;
  updatedAt: string;
};

export type LogListQuery = {
  page: number;
  event?: NotificationEvent;
  channel?: NotificationChannel;
  status?: NotificationStatus;
  recipient?: string;
  orderNumber?: string;
  from?: string;
  to?: string;
};

export type ResendBody = { reason: string; channel?: SendableChannel };

export type ResendResult = {
  id: string;
  resendOfId: string;
  channel: NotificationChannel;
  status: NotificationStatus;
  /** True when a resend made in the last 60 s was returned instead of a new one. */
  replayed: boolean;
};

export const TEMPLATE_PAGE_SIZE = 25;
export const LOG_PAGE_SIZE = 25;
/** The API's largest page; used to find one template, as there is no `GET …/:templateId`. */
export const TEMPLATE_FETCH_ALL_LIMIT = 100;
