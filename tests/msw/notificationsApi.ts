/**
 * `/admin/notifications/*` for tests, shaped like ecommerce-api notifications.admin.ts
 * (`toTemplateDto`, `toLogDto`, `resend`). Templates are edited in place; content changes raise
 * `version`. `requireReauthOnce()` makes the next change answer 403 `REAUTH_REQUIRED` until
 * `POST /admin/auth/reauth` gets "right one".
 */
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

import { AppProviders } from '@/app/App';
import type {
  NotificationEvent,
  NotificationLog,
  NotificationTemplate,
} from '@/features/notifications';
import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { NotificationLogListPage } from '@/routes/pages/notifications/NotificationLogListPage';
import { NotificationTemplateDetailPage } from '@/routes/pages/notifications/NotificationTemplateDetailPage';
import { NotificationTemplateListPage } from '@/routes/pages/notifications/NotificationTemplateListPage';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';

const tid = (n: number) => `5a000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const lid = (n: number) => `5b000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const CUSTOMER_ID = '48000000-0000-4000-8000-000000000001';
export const STAFF_USER_ID = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
export const ORDER_ID = '49000000-0000-4000-8000-000000000001';
export const ORDER_NUMBER = 'ORD-261224-00001';

export const TEMPLATE_IDS = {
  shippedEmail: tid(11),
  shippedWhatsapp: tid(101),
  outForDeliveryWhatsapp: tid(102),
  unknown: tid(999),
};

export const LOG_IDS = {
  failedEmail: lid(1),
  resetLink: lid(2),
  queued: lid(3),
  limited: lid(4),
  optedOut: lid(5),
  lowStock: lid(6),
  noAddress: lid(7),
  unknown: lid(999),
};

const BASE = ['firstName', 'brandName', 'supportEmail', 'helpUrl'];
const ORDER = [...BASE, 'orderNumber', 'orderUrl', 'amount', 'paymentMethod'];
const SHIPMENT = [...ORDER, 'shipmentNumber', 'courier', 'awb', 'trackingUrl', 'expectedDelivery'];

const EVENTS: NotificationEvent[] = [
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
];

const variablesOf = (event: NotificationEvent): string[] =>
  event === 'ORDER_SHIPPED' || event === 'ORDER_OUT_FOR_DELIVERY'
    ? event === 'ORDER_OUT_FOR_DELIVERY'
      ? [...SHIPMENT, 'codAmount']
      : SHIPMENT
    : event.startsWith('ORDER_') || event.startsWith('PAYMENT_')
      ? ORDER
      : BASE;

/** The stored HTML holds an image with a handler, to prove the preview keeps it in its frame. */
export const SHIPPED_BODY =
  '<p>Hi {{firstName}},</p><p>Your order {{orderNumber}} is on its way with {{courier}}.</p><img src="https://tracker.example/pixel.png" onerror="alert(1)">';

function seedTemplates(): NotificationTemplate[] {
  const email = EVENTS.map((event, index): NotificationTemplate => ({
    id: tid(index + 1),
    event,
    channel: 'EMAIL',
    locale: 'en',
    name: `${event.toLowerCase().replace(/_/g, ' ')} (email)`,
    subject: `Update for {{firstName}}`,
    bodyTemplate: '<p>Hi {{firstName}},</p>',
    providerTemplateName: null,
    whatsappLanguage: null,
    approvalStatus: null,
    variables: variablesOf(event),
    variableOrder: [],
    variants: {},
    version: 1,
    status: 'ACTIVE',
    updatedAt: '2026-12-01T06:30:00.000Z',
  }));
  const shipped = email.find((t) => t.id === TEMPLATE_IDS.shippedEmail)!;
  Object.assign(shipped, {
    name: 'Order shipped',
    subject: 'Your order {{orderNumber}} is on its way',
    bodyTemplate: SHIPPED_BODY,
    version: 3,
    updatedAt: '2026-12-20T06:30:00.000Z',
  });
  const whatsapp = (
    n: number,
    event: NotificationEvent,
    overrides: Partial<NotificationTemplate> = {},
  ): NotificationTemplate => ({
    ...email.find((t) => t.event === event)!,
    id: tid(n),
    channel: 'WHATSAPP',
    name: `${event.toLowerCase().replace(/_/g, ' ')} (WhatsApp)`,
    subject: null,
    bodyTemplate: 'Hi {{1}}, your order {{2}} has an update.',
    providerTemplateName: `${event.toLowerCase()}_v1`,
    whatsappLanguage: 'en',
    approvalStatus: 'APPROVED',
    variableOrder: ['firstName', 'orderNumber'],
    version: 1,
    ...overrides,
  });
  return [
    ...email,
    whatsapp(101, 'ORDER_SHIPPED', {
      name: 'Order shipped (WhatsApp)',
      bodyTemplate: 'Hi {{1}}, your order {{2}} has shipped. Track it: {{3}}',
      providerTemplateName: 'order_shipped_v1',
      variableOrder: ['firstName', 'orderNumber', 'trackingUrl'],
      version: 2,
    }),
    whatsapp(102, 'ORDER_OUT_FOR_DELIVERY', {
      variants: {
        COD: {
          whatsappTemplateName: 'order_out_for_delivery_cod_v1',
          order: ['firstName', 'orderNumber', 'codAmount'],
        },
      },
    }),
    whatsapp(103, 'ORDER_PLACED', { status: 'INACTIVE', approvalStatus: null }),
    whatsapp(104, 'ORDER_DELIVERED'),
    whatsapp(105, 'PAYMENT_FAILED', { approvalStatus: 'SUBMITTED' }),
  ];
}

type StoredLog = NotificationLog & { address: string; orderNumber: string | null };

const at = (hour: number, day = 24) =>
  `2026-12-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00.000Z`;

function attempt(
  attemptNo: number,
  status: NotificationLog['status'],
  time: string,
  extra: Partial<NotificationLog['attempts'][number]> = {},
): NotificationLog['attempts'][number] {
  return {
    attemptNo,
    type: 'SEND_ATTEMPT',
    status,
    providerStatus: null,
    errorCode: null,
    errorMessage: null,
    at: time,
    ...extra,
  };
}

function log(n: number, overrides: Partial<StoredLog>): StoredLog {
  const createdAt = overrides.createdAt ?? at(8);
  return {
    id: lid(n),
    event: 'ORDER_PLACED',
    channel: 'EMAIL',
    address: 'kabir@example.com',
    recipient: 'k***r@example.com',
    recipientUserId: '48000000-0000-4000-8000-000000000002',
    entity: { type: 'ORDER', id: '49000000-0000-4000-8000-000000000009' },
    orderNumber: 'ORD-261220-00009',
    status: 'DELIVERED',
    attemptCount: 1,
    nextAttemptAt: null,
    providerMessageId: `msg-${n}`,
    resendOfId: null,
    lastError: null,
    attempts: [attempt(1, 'SENT', createdAt, { providerStatus: 'delivered' })],
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

function seedLogs(): StoredLog[] {
  const special: StoredLog[] = [
    log(1, {
      event: 'ORDER_SHIPPED',
      address: 'meera@example.com',
      recipient: 'm***a@example.com',
      recipientUserId: CUSTOMER_ID,
      entity: { type: 'ORDER', id: ORDER_ID },
      orderNumber: ORDER_NUMBER,
      status: 'FAILED',
      attemptCount: 2,
      providerMessageId: null,
      lastError: { code: 'PROVIDER_TIMEOUT', message: 'The provider did not answer.' },
      attempts: [
        attempt(1, 'FAILED', at(9), { errorCode: 'PROVIDER_TIMEOUT', errorMessage: 'Timed out.' }),
        attempt(2, 'FAILED', at(9), {
          errorCode: 'PROVIDER_TIMEOUT',
          errorMessage: 'The provider did not answer.',
        }),
      ],
      createdAt: at(9),
      updatedAt: at(9),
    }),
    log(2, { event: 'PASSWORD_RESET_REQUESTED', status: 'SENT', entity: { type: null, id: null } }),
    log(3, {
      event: 'ORDER_CONFIRMED',
      channel: 'WHATSAPP',
      address: '+919876543210',
      recipient: '+91******3210',
      status: 'QUEUED',
      attempts: [],
      attemptCount: 0,
      nextAttemptAt: '2026-12-25T03:30:00.000Z',
    }),
    log(4, { event: 'PAYMENT_FAILED', status: 'FAILED' }),
    log(5, { event: 'ORDER_DELIVERED', status: 'SENT' }),
    log(6, {
      event: 'LOW_STOCK_ALERT',
      status: 'SENT',
      address: 'asha@example.com',
      recipient: 'a***a@example.com',
      recipientUserId: STAFF_USER_ID,
      entity: { type: null, id: null },
      orderNumber: null,
    }),
    log(7, { event: 'ORDER_CANCELLED', status: 'SENT', recipientUserId: null }),
  ];
  // Newest first, a minute apart, then older fillers.
  special.forEach((l, index) => {
    l.createdAt = `2026-12-24T09:${String(59 - index).padStart(2, '0')}:00.000Z`;
  });
  const fillers = Array.from({ length: 20 }, (_, index) =>
    log(100 + index, { createdAt: at(8, 20 - Math.floor(index / 4)) }),
  );
  return [...special, ...fillers];
}

let reauthNeeded = false;
export function requireReauthOnce(): void {
  reauthNeeded = true;
}

const bad = (
  status: number,
  code: string,
  message: string,
  details?: { field?: string; code: string; message: string }[],
) => HttpResponse.json(errorEnvelope(code, message, details), { status });

const PLACEHOLDER = /\{\{\s*([A-Za-z][A-Za-z0-9_]*|\d{1,2})\s*\}\}/g;
const unknownIn = (text: string, allowed: string[]) =>
  [...text.matchAll(PLACEHOLDER)].map((m) => m[1]!).filter((name) => !allowed.includes(name));

const TOKEN_BEARING = new Set([
  'VERIFICATION_REQUESTED',
  'PASSWORD_RESET_REQUESTED',
  'STAFF_INVITED',
]);

const toDto = ({ address: _a, orderNumber: _o, ...rest }: StoredLog): NotificationLog => rest;

/** Registers the handlers with fresh data; returns the data so a test can change it. */
export function notificationsApi() {
  reauthNeeded = false;
  const templates = seedTemplates();
  const logs = seedLogs();
  /** Resends made "within the last minute" (answered as a replay) and per-day counts. */
  const recentResend = new Map<string, string>();
  const resendCount = new Map<string, number>([[LOG_IDS.limited, 3]]);
  let clock = 0;
  let nextLog = 500;

  server.use(
    http.post(`${API}/admin/auth/reauth`, async ({ request }) => {
      const body = (await record(request)) as { password?: string };
      if (body.password !== 'right one') {
        return bad(401, 'INVALID_CREDENTIALS', 'Password is incorrect.');
      }
      reauthNeeded = false;
      return HttpResponse.json(envelope({ reauthenticated: true }));
    }),

    http.get(`${API}/admin/notifications/templates`, ({ request }) => {
      const p = seen(request).searchParams;
      const page = Number(p.get('page') ?? '1');
      const limit = Number(p.get('limit') ?? '25');
      if (limit > 100) return bad(422, 'VALIDATION_ERROR', 'One or more fields are invalid.');
      const event = p.get('event');
      const channel = p.get('channel');
      const rows = templates.filter(
        (t) => (event === null || t.event === event) && (channel === null || t.channel === channel),
      );
      const slice = rows.slice((page - 1) * limit, page * limit);
      return HttpResponse.json(envelope(slice, pageMeta(page, limit, rows.length)));
    }),

    http.patch(`${API}/admin/notifications/templates/:templateId`, async ({ request, params }) => {
      const body = (await record(request)) as Record<string, unknown>;
      if (reauthNeeded) {
        return bad(403, 'REAUTH_REQUIRED', 'Please confirm your password to continue.');
      }
      const t = templates.find((x) => x.id === params.templateId);
      if (t === undefined) return bad(404, 'NOT_FOUND', 'Template not found.');
      const emailOnly = ['subject', 'bodyTemplate'];
      const whatsappOnly = [
        'providerTemplateName',
        'whatsappLanguage',
        'approvalStatus',
        'variableOrder',
      ];
      for (const field of t.channel === 'EMAIL' ? whatsappOnly : emailOnly) {
        if (body[field] !== undefined) {
          return bad(422, 'VALIDATION_ERROR', 'Not editable.', [
            { field, code: 'NOT_EDITABLE', message: 'This field cannot be changed here.' },
          ]);
        }
      }
      for (const field of ['subject', 'bodyTemplate']) {
        const value = body[field];
        if (typeof value !== 'string') continue;
        const unknown = unknownIn(value, t.variables);
        if (unknown.length > 0) {
          return bad(422, 'VALIDATION_ERROR', 'The template uses variables that are not allowed.', [
            {
              field,
              code: 'UNKNOWN_VARIABLE',
              message: `Unknown variables: ${unknown.join(', ')}.`,
            },
          ]);
        }
      }
      const content = [...emailOnly, ...whatsappOnly].some(
        (f) => f !== 'approvalStatus' && body[f] !== undefined,
      );
      Object.assign(t, body);
      if (content) t.version += 1;
      clock += 1;
      t.updatedAt = `2026-12-24T10:${String(clock).padStart(2, '0')}:00.000Z`;
      return HttpResponse.json(envelope(t));
    }),

    http.get(`${API}/admin/notifications/logs`, ({ request }) => {
      const p = seen(request).searchParams;
      const page = Number(p.get('page') ?? '1');
      const limit = Number(p.get('limit') ?? '25');
      const recipient = p.get('recipient');
      const orderNumber = p.get('orderNumber');
      const from = p.get('from');
      const to = p.get('to');
      const rows = logs
        .filter((l) => {
          for (const key of ['event', 'channel', 'status'] as const) {
            const wanted = p.get(key);
            if (wanted !== null && l[key] !== wanted) return false;
          }
          if (recipient !== null && !l.address.includes(recipient)) return false;
          if (orderNumber !== null && l.orderNumber !== orderNumber) return false;
          const day = l.createdAt.slice(0, 10);
          if (from !== null && day < from) return false;
          if (to !== null && day > to) return false;
          return true;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const slice = rows.slice((page - 1) * limit, page * limit).map(toDto);
      return HttpResponse.json(envelope(slice, pageMeta(page, limit, rows.length)));
    }),

    http.post(`${API}/admin/notifications/:notificationId/resend`, async ({ request, params }) => {
      const body = (await record(request)) as { reason?: string; channel?: string };
      if (reauthNeeded) {
        return bad(403, 'REAUTH_REQUIRED', 'Please confirm your password to continue.');
      }
      const original = logs.find((l) => l.id === params.notificationId);
      if (original === undefined) return bad(404, 'NOT_FOUND', 'Notification not found.');
      const reason = (body.reason ?? '').trim();
      if (reason.length < 3 || reason.length > 500) {
        return bad(422, 'VALIDATION_ERROR', 'One or more fields are invalid.', [
          {
            field: 'reason',
            code: 'too_small',
            message: 'Too small: expected string to have >=3 characters',
          },
        ]);
      }
      if (TOKEN_BEARING.has(original.event) || original.event === 'LOW_STOCK_ALERT') {
        const message =
          'This notification cannot be resent (customers must request a fresh link or code).';
        return bad(422, 'VALIDATION_ERROR', message, [{ code: 'RESEND_NOT_ALLOWED', message }]);
      }
      if (original.status !== 'FAILED' && original.status !== 'SENT') {
        return bad(
          409,
          'INVALID_STATE_TRANSITION',
          'Only failed or sent notifications can be resent.',
        );
      }
      const recent = recentResend.get(original.id);
      const channel = (body.channel ?? original.channel) as NotificationLog['channel'];
      if (recent !== undefined) {
        return HttpResponse.json(
          envelope({
            id: recent,
            resendOfId: original.id,
            channel,
            status: 'QUEUED',
            replayed: true,
          }),
          { status: 200 },
        );
      }
      if ((resendCount.get(original.id) ?? 0) >= 3) {
        return bad(429, 'RATE_LIMITED', 'This notification was already resent 3 times today.', [
          { code: 'RESEND_LIMIT', message: 'Resend limit reached.' },
        ]);
      }
      if (channel !== original.channel && original.recipientUserId === null) {
        const message = 'The customer has no address for this channel.';
        return bad(422, 'VALIDATION_ERROR', message, [
          { field: 'channel', code: 'NO_ADDRESS', message },
        ]);
      }
      if (original.id === LOG_IDS.optedOut && channel === 'WHATSAPP') {
        const message = 'The recipient has not opted in to this channel.';
        return bad(422, 'VALIDATION_ERROR', message, [
          { field: 'channel', code: 'RECIPIENT_OPTED_OUT', message },
        ]);
      }
      nextLog += 1;
      const child = log(nextLog, {
        ...original,
        id: lid(nextLog),
        channel,
        status: 'QUEUED',
        attemptCount: 0,
        attempts: [attempt(0, 'QUEUED', '2026-12-24T10:30:00.000Z', { type: 'RESEND' })],
        lastError: null,
        providerMessageId: null,
        resendOfId: original.id,
        createdAt: '2026-12-24T10:30:00.000Z',
        updatedAt: '2026-12-24T10:30:00.000Z',
      });
      logs.push(child);
      recentResend.set(original.id, child.id);
      resendCount.set(original.id, (resendCount.get(original.id) ?? 0) + 1);
      return HttpResponse.json(
        envelope({
          id: child.id,
          resendOfId: original.id,
          channel,
          status: 'QUEUED',
          replayed: false,
        }),
        { status: 201 },
      );
    }),
  );
  return { templates, logs };
}

/**
 * The notification pages are not in the app's route tree yet, so tests mount them in a small
 * tree of their own, behind the same guards and inside the application's providers.
 */
export function renderNotificationPages(path: string, state?: unknown) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const routes: RouteObject[] = [
    { path: 'login', element: createElement('h1', null, 'Sign in') },
    {
      Component: RequireStaffAuth,
      children: [
        {
          element: createElement(RequirePermission, { perm: 'notifications.view' }),
          children: [
            { path: 'notifications/templates', Component: NotificationTemplateListPage },
            {
              path: 'notifications/templates/:templateId',
              Component: NotificationTemplateDetailPage,
            },
            { path: 'notifications/logs', Component: NotificationLogListPage },
          ],
        },
      ],
    },
  ];
  const router = createMemoryRouter(routes, {
    initialEntries: [state === undefined ? path : { pathname: path, state }],
  });
  const view = render(
    createElement(AppProviders, {
      queryClient,
      children: createElement(RouterProvider, { router }),
    }),
  );
  const location = (): string => `${router.state.location.pathname}${router.state.location.search}`;
  return { ...view, router, location, user: userEvent.setup() };
}
