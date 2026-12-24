/**
 * A small in-memory API for the payment and refund screens. Shapes and rules follow ecommerce-api
 * `modules/payments` (payments.mapper.ts, payments.service.ts) and `modules/refunds`
 * (refunds.service.ts, refunds.core.ts `createRefundForOrder`, refunds.routes.ts):
 *
 * - approve / retry / complete answer 403 `REAUTH_REQUIRED` while `requireRefundReauthOnce()`
 *   is in force, BEFORE the idempotency step (like the API's middleware order);
 * - create / approve / retry / complete need an `Idempotency-Key`; the same key with the same
 *   body replays the stored answer, with another body it is 409 `IDEMPOTENCY_CONFLICT`;
 * - create works the amount out from the order and answers 422 `AMOUNT_MISMATCH` (with
 *   `meta.computed`) when the client's amount differs.
 */
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

import { AppProviders } from '@/app/App';
import type { AdminOrder, OrderLine, OrderPayment } from '@/features/orders';
import type { PaymentDetail, RefundDetail, RefundStatus } from '@/features/payments';
import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { CreateRefundPage } from '@/routes/pages/payments/CreateRefundPage';
import { PaymentDetailPage } from '@/routes/pages/payments/PaymentDetailPage';
import { PaymentListPage } from '@/routes/pages/payments/PaymentListPage';
import { RefundDetailPage } from '@/routes/pages/payments/RefundDetailPage';
import { RefundListPage } from '@/routes/pages/payments/RefundListPage';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';
import { catalogManager, STAFF_ID } from './session';

const uuid = (prefix: string, n: number) =>
  `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const ORDERS = {
  main: uuid('52000000', 1),
  cod: uuid('52000000', 2),
  partial: uuid('52000000', 3),
  other: uuid('52000000', 4),
};
export const PAYMENTS = {
  captured: uuid('50000000', 1),
  failed: uuid('50000000', 2),
  partial: uuid('50000000', 3),
  mismatch: uuid('50000000', 4),
};
export const REFUNDS = {
  requested: uuid('51000000', 1),
  byManager: uuid('51000000', 2),
  bySuperadmin: uuid('51000000', 3),
  failed: uuid('51000000', 4),
  exhausted: uuid('51000000', 5),
  approvedBank: uuid('51000000', 6),
  done1: uuid('51000000', 7),
  done2: uuid('51000000', 8),
  gatewayProcessing: uuid('51000000', 9),
};
export const LINES = {
  mainA: uuid('53000000', 1),
  mainB: uuid('53000000', 2),
  cod: uuid('53000000', 3),
  partial: uuid('53000000', 4),
};
export const OTHER_STAFF = 'dddddddd-2222-4222-8222-dddddddddddd';

const NOW = '2026-12-24T06:00:00.000Z';
const at = (day: number, hour = 5) =>
  `2026-12-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:30:00.000Z`;

// ── money in paise, as the API's Decimal maths ─────────────────────────────
const paise = (m: string) => Math.round(Number(m) * 100);
const money = (p: number) => `${Math.trunc(p / 100)}.${String(Math.abs(p) % 100).padStart(2, '0')}`;

function line(id: string, n: number, overrides: Partial<OrderLine>): OrderLine {
  const zero = { rate: '0.00', amount: '0.00' };
  return {
    id,
    lineNo: n,
    productId: '34000000-0000-4000-8000-000000000001',
    variantId: '35000000-0000-4000-8000-000000000001',
    productName: 'Kundan Pearl Jhumkas',
    variantName: 'Gold',
    sku: 'KPJ-001-GLD',
    attributes: [],
    imageUrl: null,
    hsnCode: '7117',
    quantity: 1,
    mrp: '1499.00',
    unitPrice: '1000.00',
    promotionDiscount: '0.00',
    couponDiscount: '0.00',
    taxableValue: '970.87',
    tax: {
      ratePercent: '3.00',
      cgst: zero,
      sgst: zero,
      utgst: zero,
      igst: { rate: '3.00', amount: '29.13' },
      taxAmount: '29.13',
    },
    lineTotal: '1000.00',
    quantityShipped: 0,
    quantityCancelled: 0,
    quantityRefunded: 0,
    ...overrides,
  };
}

type OrderSpec = {
  id: string;
  number: string;
  method: 'ONLINE' | 'COD';
  paymentStatus: AdminOrder['paymentStatus'];
  status: AdminOrder['status'];
  items: OrderLine[];
  shipping: string;
  invoiced: boolean;
};

function makeOrder(spec: OrderSpec): AdminOrder {
  const itemsTotal = spec.items.reduce((s, l) => s + paise(l.lineTotal), 0);
  const total = money(itemsTotal + paise(spec.shipping));
  const zero = '0.00';
  return {
    id: spec.id,
    orderNumber: spec.number,
    customer: {
      id: '42000000-0000-4000-8000-000000000001',
      name: 'Meera Iyer',
      email: 'meera@example.com',
      phone: null,
    },
    status: spec.status,
    paymentMethod: spec.method,
    paymentStatus: spec.paymentStatus,
    currency: 'INR',
    supplyType: 'INTER_STATE',
    placeOfSupplyStateCode: '33',
    buyerGstin: null,
    buyerLegalName: null,
    couponCode: null,
    shippingMethod: 'Standard delivery',
    customerNote: null,
    billingAddress: null,
    shippingAddress: null,
    placedAt: at(18),
    confirmedAt: at(18),
    shippedAt: null,
    deliveredAt: null,
    cancellationRequestedAt: null,
    cancelledAt: null,
    cancellationReason: null,
    items: spec.items,
    totals: {
      subtotal: money(itemsTotal),
      itemDiscountTotal: zero,
      couponDiscountTotal: zero,
      shippingCharge: spec.shipping,
      shippingDiscount: zero,
      codCharge: zero,
      taxableTotal: zero,
      cgstTotal: zero,
      sgstTotal: zero,
      utgstTotal: zero,
      igstTotal: zero,
      taxTotal: zero,
      roundOff: zero,
      grandTotal: total,
      refundedTotal: zero,
      pricesIncludeTax: true,
    },
    statusHistory: [],
    notes: [],
    payments: [],
    shipments: [],
    invoices: spec.invoiced
      ? [
          {
            id: uuid('54000000', 1),
            invoiceNumber: 'INV/2627/000001',
            type: 'TAX_INVOICE',
            issuedAt: at(19),
          },
        ]
      : [],
    refunds: [],
    auditTrail: { entityType: 'Order', entityId: spec.id },
    allowedTransitions: [],
  };
}

function seedOrders(): AdminOrder[] {
  return [
    makeOrder({
      id: ORDERS.main,
      number: 'ORD-261218-00001',
      method: 'ONLINE',
      paymentStatus: 'CAPTURED',
      status: 'DELIVERED',
      items: [
        line(LINES.mainA, 1, { quantity: 2, lineTotal: '2000.00' }),
        line(LINES.mainB, 2, {
          productName: 'Silver Anklet',
          variantName: null,
          sku: 'SAK-002',
          unitPrice: '499.00',
          lineTotal: '499.00',
        }),
      ],
      shipping: '99.00',
      invoiced: true,
    }),
    makeOrder({
      id: ORDERS.cod,
      number: 'ORD-261218-00002',
      method: 'COD',
      paymentStatus: 'CAPTURED',
      status: 'DELIVERED',
      items: [line(LINES.cod, 1, { unitPrice: '1499.00', lineTotal: '1499.00' })],
      shipping: '0.00',
      invoiced: true,
    }),
    makeOrder({
      id: ORDERS.partial,
      number: 'ORD-261218-00003',
      method: 'ONLINE',
      paymentStatus: 'PARTIALLY_REFUNDED',
      status: 'DELIVERED',
      items: [line(LINES.partial, 1, { quantity: 3, lineTotal: '1000.00', quantityRefunded: 2 })],
      shipping: '0.00',
      invoiced: false,
    }),
    makeOrder({
      id: ORDERS.other,
      number: 'ORD-261218-00004',
      method: 'ONLINE',
      paymentStatus: 'CAPTURED',
      status: 'DELIVERED',
      items: [line(uuid('53000000', 9), 1, { quantity: 1, lineTotal: '2598.00' })],
      shipping: '0.00',
      invoiced: false,
    }),
  ];
}

function txn(n: number, type: string, overrides: Partial<PaymentDetail['transactions'][number]>) {
  return {
    id: uuid('55000000', n),
    type,
    status: null,
    amount: null,
    providerRef: null,
    providerEventId: null,
    signatureVerified: false,
    errorCode: null,
    createdAt: at(18, 5),
    ...overrides,
  };
}

function seedPayments(): PaymentDetail[] {
  const base = {
    currency: 'INR',
    provider: 'mock',
    instrumentType: 'UPI',
    failureCode: null,
    failureReason: null,
    failedAt: null,
    expiresAt: null,
    updatedAt: at(18, 6),
    orderStatus: 'DELIVERED',
  };
  return [
    {
      ...base,
      id: PAYMENTS.captured,
      orderId: ORDERS.main,
      orderNumber: 'ORD-261218-00001',
      orderGrandTotal: '2598.00',
      attemptNo: 1,
      method: 'ONLINE',
      status: 'CAPTURED',
      amount: '2598.00',
      refundedAmount: '0.00',
      providerOrderId: 'order_mock_0001',
      providerPaymentId: 'pay_mock_0001',
      capturedAt: at(18, 6),
      createdAt: at(18, 5),
      transactions: [
        txn(1, 'CREATE_ORDER', {
          status: 'created',
          amount: '2598.00',
          providerRef: 'order_mock_0001',
        }),
        txn(2, 'CAPTURE', {
          status: 'captured',
          amount: '2598.00',
          providerRef: 'pay_mock_0001',
          signatureVerified: true,
          createdAt: at(18, 6),
        }),
        txn(3, 'WEBHOOK', {
          status: 'payment.captured',
          providerEventId: 'evt_mock_0001',
          signatureVerified: true,
          createdAt: at(18, 6),
        }),
      ],
    },
    {
      ...base,
      id: PAYMENTS.failed,
      orderId: ORDERS.other,
      orderNumber: 'ORD-261218-00004',
      orderGrandTotal: '2598.00',
      attemptNo: 1,
      method: 'ONLINE',
      status: 'FAILED',
      amount: '2598.00',
      refundedAmount: '0.00',
      providerOrderId: 'order_mock_0004',
      providerPaymentId: null,
      instrumentType: null,
      failureCode: 'BAD_REQUEST_ERROR',
      failureReason: 'Payment declined by bank',
      failedAt: at(17, 5),
      capturedAt: null,
      createdAt: at(17, 4),
      transactions: [
        txn(4, 'FAIL', { status: 'failed', errorCode: 'BAD_REQUEST_ERROR', createdAt: at(17, 5) }),
      ],
    },
    {
      ...base,
      id: PAYMENTS.partial,
      orderId: ORDERS.partial,
      orderNumber: 'ORD-261218-00003',
      orderGrandTotal: '1000.00',
      attemptNo: 1,
      method: 'ONLINE',
      status: 'PARTIALLY_REFUNDED',
      amount: '1000.00',
      refundedAmount: '666.66',
      providerOrderId: 'order_mock_0003',
      providerPaymentId: 'pay_mock_0003',
      capturedAt: at(16, 6),
      createdAt: at(16, 5),
      transactions: [],
    },
    {
      ...base,
      id: PAYMENTS.mismatch,
      orderId: ORDERS.other,
      orderNumber: 'ORD-261218-00004',
      orderGrandTotal: '2598.00',
      attemptNo: 2,
      method: 'ONLINE',
      status: 'CAPTURED',
      amount: '2500.00',
      refundedAmount: '0.00',
      providerOrderId: 'order_mock_0005',
      providerPaymentId: 'pay_mock_0005',
      capturedAt: at(17, 7),
      createdAt: at(17, 6),
      transactions: [],
    },
  ];
}

function refund(
  id: string,
  n: number,
  spec: Partial<RefundDetail> & Pick<RefundDetail, 'status' | 'method' | 'amount'>,
): RefundDetail {
  return {
    id,
    refundNumber: `RFD-2612${String(10 + n)}-${String(n).padStart(5, '0')}`,
    orderId: ORDERS.other,
    orderNumber: 'ORD-261218-00004',
    paymentId: PAYMENTS.mismatch,
    itemsAmount: spec.amount,
    shippingRefund: '0.00',
    taxableValue: money(Math.round(paise(spec.amount) / 1.03)),
    taxAmount: money(paise(spec.amount) - Math.round(paise(spec.amount) / 1.03)),
    restock: false,
    items: [
      {
        orderItemId: uuid('53000000', 9),
        sku: 'KPJ-001-GLD',
        productName: 'Kundan Pearl Jhumkas',
        variantName: 'Gold',
        quantity: 1,
        amount: spec.amount,
        taxableValue: money(Math.round(paise(spec.amount) / 1.03)),
        taxAmount: money(paise(spec.amount) - Math.round(paise(spec.amount) / 1.03)),
        restock: false,
      },
    ],
    reason: { code: 'DAMAGED_ITEM', text: 'Stone missing on arrival' },
    requestedBy: { type: 'STAFF', id: OTHER_STAFF },
    approvedBy: null,
    rejectedBy: null,
    providerRefundId: null,
    payoutReference: null,
    retryCount: 0,
    failureReason: null,
    creditNote: null,
    timeline: [{ status: 'REQUESTED', at: at(20) }],
    createdAt: at(20),
    ...spec,
  };
}

function seedRefunds(): RefundDetail[] {
  const partialLine = (amount: string) => ({
    orderItemId: LINES.partial,
    sku: 'KPJ-001-GLD',
    productName: 'Kundan Pearl Jhumkas',
    variantName: 'Gold',
    quantity: 1,
    amount,
    taxableValue: '323.62',
    taxAmount: '9.71',
    restock: false,
  });
  return [
    refund(REFUNDS.requested, 1, {
      status: 'REQUESTED',
      method: 'ORIGINAL_PAYMENT_METHOD',
      amount: '1299.00',
    }),
    refund(REFUNDS.byManager, 2, {
      status: 'REQUESTED',
      method: 'BANK_TRANSFER',
      amount: '499.00',
      requestedBy: { type: 'STAFF', id: catalogManager.id },
    }),
    refund(REFUNDS.bySuperadmin, 3, {
      status: 'REQUESTED',
      method: 'ORIGINAL_PAYMENT_METHOD',
      amount: '250.00',
      requestedBy: { type: 'STAFF', id: STAFF_ID },
    }),
    refund(REFUNDS.failed, 4, {
      status: 'FAILED',
      method: 'ORIGINAL_PAYMENT_METHOD',
      amount: '300.00',
      retryCount: 1,
      failureReason: 'Gateway timeout',
      approvedBy: { id: OTHER_STAFF, at: at(21) },
      timeline: [
        { status: 'REQUESTED', at: at(20) },
        { status: 'APPROVED', at: at(21) },
        { status: 'FAILED', at: at(21, 6) },
      ],
    }),
    refund(REFUNDS.exhausted, 5, {
      status: 'FAILED',
      method: 'ORIGINAL_PAYMENT_METHOD',
      amount: '150.00',
      retryCount: 5,
      failureReason: 'Gateway timeout',
    }),
    refund(REFUNDS.approvedBank, 6, {
      status: 'APPROVED',
      method: 'BANK_TRANSFER',
      amount: '199.00',
      requestedBy: { type: 'CUSTOMER', id: null },
      approvedBy: { id: OTHER_STAFF, at: at(22) },
      creditNote: { id: uuid('54000000', 6), number: 'CN/2627/000006', issuedAt: at(22) },
      timeline: [
        { status: 'REQUESTED', at: at(21) },
        { status: 'APPROVED', at: at(22) },
      ],
    }),
    refund(REFUNDS.done1, 7, {
      status: 'COMPLETED',
      method: 'ORIGINAL_PAYMENT_METHOD',
      amount: '333.33',
      orderId: ORDERS.partial,
      orderNumber: 'ORD-261218-00003',
      paymentId: PAYMENTS.partial,
      items: [partialLine('333.33')],
      reason: { code: 'CUSTOMER_REQUEST', text: null },
      createdAt: at(16, 8),
    }),
    refund(REFUNDS.done2, 8, {
      status: 'COMPLETED',
      method: 'ORIGINAL_PAYMENT_METHOD',
      amount: '333.33',
      orderId: ORDERS.partial,
      orderNumber: 'ORD-261218-00003',
      paymentId: PAYMENTS.partial,
      items: [partialLine('333.33')],
      reason: { code: 'CUSTOMER_REQUEST', text: null },
      createdAt: at(16, 9),
    }),
    refund(REFUNDS.gatewayProcessing, 9, {
      status: 'PROCESSING',
      method: 'ORIGINAL_PAYMENT_METHOD',
      amount: '120.00',
      providerRefundId: 'rfnd_mock_0009',
    }),
  ];
}

// ── re-authentication ─────────────────────────────────────────────────────
let reauthNeeded = false;
export function requireRefundReauthOnce(): void {
  reauthNeeded = true;
}

const bad = (
  status: number,
  code: string,
  message: string,
  details?: { field?: string; code: string; message: string; meta?: unknown }[],
) =>
  HttpResponse.json(
    errorEnvelope(code, message, details as { field?: string; code: string; message: string }[]),
    { status },
  );

type Actor = { id: string; isSuperadmin: boolean };
type Options = {
  /** Who the API believes is signed in (for maker-checker). Default: the Superadmin. */
  actor?: Actor;
  /** What the gateway answers after approve / retry of an original-method refund. */
  gateway?: 'PROCESSING' | 'COMPLETED' | 'FAILED';
};

const PAID = new Set(['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED']);

/** Registers the handlers with fresh data; returns the data so a test can change it. */
export function paymentsApi(options: Options = {}) {
  reauthNeeded = false;
  const actor = options.actor ?? { id: STAFF_ID, isSuperadmin: true };
  const gateway = options.gateway ?? 'PROCESSING';
  const orders = seedOrders();
  const payments = seedPayments();
  const refunds = seedRefunds();
  const keys = new Map<string, { body: string; response: { status: number; json: unknown } }>();
  let counter = 100;

  const findRefund = (id: unknown) => refunds.find((r) => r.id === id);
  const notFound = (what: string) => bad(404, 'NOT_FOUND', `${what} not found.`);
  const invalid = (message: string) =>
    bad(409, 'INVALID_STATE_TRANSITION', message, [
      { field: 'status', code: 'INVALID_STATE_TRANSITION', message },
    ]);
  const ok = (data: unknown) => ({ status: 200, json: envelope(data) });
  const answer = (r: { status: number; json: unknown }) =>
    HttpResponse.json(r.json as object, { status: r.status });

  /**
   * The API's middleware order for idempotent writes: re-auth (when the route asks for it), the
   * key, then the handler; the answer is stored under the key (a 4xx too).
   */
  const idempotent = async (
    request: Request,
    reauth: boolean,
    run: (body: Record<string, unknown>) => { status: number; json: unknown },
  ) => {
    const body = ((await record(request)) ?? {}) as Record<string, unknown>;
    if (reauth && reauthNeeded) {
      return bad(403, 'REAUTH_REQUIRED', 'Please confirm your password to continue.');
    }
    const key = request.headers.get('idempotency-key');
    if (key === null) return bad(400, 'BAD_REQUEST', 'Idempotency-Key header is required.');
    const hash = `${new URL(request.url).pathname} ${JSON.stringify(body)}`;
    const stored = keys.get(key);
    if (stored !== undefined) {
      if (stored.body !== hash) {
        return bad(409, 'IDEMPOTENCY_CONFLICT', 'This key was used for another request.', [
          { code: 'PAYLOAD_MISMATCH', message: 'Use a new key for a new request.' },
        ]);
      }
      return answer(stored.response);
    }
    const response = run(body);
    keys.set(key, { body: hash, response });
    return answer(response);
  };
  const fail = (
    status: number,
    code: string,
    message: string,
    details?: { field?: string; code: string; message: string; meta?: unknown }[],
  ) => ({ status, json: errorEnvelope(code, message, details as never) });

  const orderView = (o: AdminOrder): AdminOrder => ({
    ...o,
    payments: payments
      .filter((p) => p.orderId === o.id)
      .map((p): OrderPayment => ({
        id: p.id,
        attemptNo: p.attemptNo,
        method: p.method,
        status: p.status,
        provider: p.provider,
        providerPaymentId: p.providerPaymentId,
        amount: p.amount,
        amountRefunded: p.refundedAmount,
        capturedAt: p.capturedAt,
        failedAt: p.failedAt,
        createdAt: p.createdAt,
        transactions: [],
      })),
    refunds: refunds
      .filter((r) => r.orderId === o.id)
      .map((r) => ({
        id: r.id,
        refundNumber: r.refundNumber,
        status: r.status,
        amount: r.amount,
        method: r.method,
        createdAt: r.createdAt,
      })),
  });

  const gatewayStep = (r: RefundDetail) => {
    if (r.method !== 'ORIGINAL_PAYMENT_METHOD') return;
    r.status = 'PROCESSING';
    r.timeline.push({ status: 'PROCESSING', at: NOW });
    if (gateway === 'COMPLETED') {
      r.status = 'COMPLETED';
      r.providerRefundId = 'rfnd_mock_new';
      r.timeline.push({ status: 'COMPLETED', at: NOW });
    } else if (gateway === 'FAILED') {
      r.status = 'FAILED';
      r.failureReason = 'Gateway refused';
      r.timeline.push({ status: 'FAILED', at: NOW });
    }
  };

  /** refunds.core.ts `createRefundForOrder`, in paise. */
  const create = (body: Record<string, unknown>) => {
    const o = orders.find((x) => x.id === body.orderId);
    if (o === undefined) return fail(404, 'NOT_FOUND', 'Order not found.');
    const paid = payments.filter((p) => p.orderId === o.id && PAID.has(p.status));
    const codPaid = o.paymentMethod === 'COD' && PAID.has(o.paymentStatus);
    if (paid.length === 0 && !codPaid) {
      return fail(422, 'VALIDATION_ERROR', 'One or more fields are invalid.', [
        {
          field: 'orderId',
          code: 'ORDER_NOT_PAID',
          message: 'This order has no captured payment to refund.',
        },
      ]);
    }
    const cap =
      paid.length > 0 ? paid.reduce((s, p) => s + paise(p.amount), 0) : paise(o.totals.grandTotal);
    const method =
      (body.method as string | undefined) ??
      (o.paymentMethod === 'COD' ? 'BANK_TRANSFER' : 'ORIGINAL_PAYMENT_METHOD');
    if (o.paymentMethod === 'COD' && method !== 'BANK_TRANSFER') {
      return fail(422, 'VALIDATION_ERROR', 'One or more fields are invalid.', [
        {
          field: 'method',
          code: 'METHOD_NOT_ALLOWED',
          message: 'COD orders are refunded by bank transfer.',
        },
      ]);
    }
    const prior = refunds.filter((r) => r.orderId === o.id && r.status !== 'REJECTED');
    const refundable = cap - prior.reduce((s, r) => s + paise(r.amount), 0);
    const priorOf = (itemId: string) => {
      const rows = prior.flatMap((r) => r.items).filter((l) => l.orderItemId === itemId);
      return {
        quantity: rows.reduce((s, l) => s + l.quantity, 0),
        amount: rows.reduce((s, l) => s + paise(l.amount), 0),
      };
    };
    const lines: { item: OrderLine; quantity: number; amount: number }[] = [];
    let shipping = 0;
    const items = body.items as
      { orderItemId: string; quantity: number; restock: boolean }[] | undefined;
    if (items === undefined) {
      for (const item of o.items) {
        const p = priorOf(item.id);
        if (item.quantity - p.quantity <= 0) continue;
        lines.push({
          item,
          quantity: item.quantity - p.quantity,
          amount: paise(item.lineTotal) - p.amount,
        });
      }
      shipping = Math.max(0, refundable - lines.reduce((s, l) => s + l.amount, 0));
    } else {
      for (const [index, req] of items.entries()) {
        const item = o.items.find((i) => i.id === req.orderItemId);
        if (item === undefined) {
          return fail(422, 'VALIDATION_ERROR', 'One or more fields are invalid.', [
            {
              field: `items[${index}]`,
              code: 'UNKNOWN_ORDER_ITEM',
              message: 'The line does not belong to this order.',
            },
          ]);
        }
        const p = priorOf(item.id);
        const remaining = item.quantity - p.quantity;
        if (req.quantity > remaining) {
          return fail(422, 'VALIDATION_ERROR', 'Quantity exceeds the refundable quantity.', [
            {
              field: `items[${index}].quantity`,
              code: 'QUANTITY_EXCEEDS_REFUNDABLE',
              message: 'Quantity exceeds the refundable quantity.',
              meta: { refundable: remaining },
            },
          ]);
        }
        const amount =
          req.quantity === remaining
            ? paise(item.lineTotal) - p.amount
            : Math.round((paise(item.lineTotal) * req.quantity) / item.quantity);
        lines.push({ item, quantity: req.quantity, amount });
      }
      shipping = body.shippingRefund === undefined ? 0 : paise(body.shippingRefund as string);
    }
    const amount = lines.reduce((s, l) => s + l.amount, 0) + shipping;
    if (amount <= 0) {
      return fail(422, 'VALIDATION_ERROR', 'One or more fields are invalid.', [
        {
          field: 'orderId',
          code: 'NOTHING_TO_REFUND',
          message: 'Nothing is left to refund on this order.',
        },
      ]);
    }
    if (amount > refundable) {
      return fail(422, 'VALIDATION_ERROR', 'One or more fields are invalid.', [
        {
          field: 'amount',
          code: 'REFUND_EXCEEDS_PAID',
          message: `Refunds cannot exceed the amount paid (${money(refundable)} left).`,
        },
      ]);
    }
    if (body.amount !== undefined && paise(body.amount as string) !== amount) {
      return fail(422, 'VALIDATION_ERROR', 'The amount does not match the computed refund.', [
        {
          field: 'amount',
          code: 'AMOUNT_MISMATCH',
          message: 'The amount does not match the computed refund.',
          meta: { computed: money(amount) },
        },
      ]);
    }
    counter += 1;
    const created: RefundDetail = {
      id: uuid('51000000', counter),
      refundNumber: `RFD-261224-${String(counter).padStart(5, '0')}`,
      orderId: o.id,
      orderNumber: o.orderNumber,
      paymentId: paid[0]?.id ?? null,
      status: 'REQUESTED',
      method: method as RefundDetail['method'],
      amount: money(amount),
      itemsAmount: money(amount - shipping),
      shippingRefund: money(shipping),
      taxableValue: money(amount - shipping),
      taxAmount: '0.00',
      restock: items?.some((i) => i.restock) ?? false,
      items: lines.map((l) => ({
        orderItemId: l.item.id,
        sku: l.item.sku,
        productName: l.item.productName,
        variantName: l.item.variantName,
        quantity: l.quantity,
        amount: money(l.amount),
        taxableValue: money(l.amount),
        taxAmount: '0.00',
        restock: items?.some((i) => i.restock) ?? false,
      })),
      reason: {
        code: (body.reasonCode as string | undefined) ?? 'OTHER',
        text: body.reason as string,
      },
      requestedBy: { type: 'STAFF', id: actor.id },
      approvedBy: null,
      rejectedBy: null,
      providerRefundId: null,
      payoutReference: null,
      retryCount: 0,
      failureReason: null,
      creditNote: null,
      timeline: [{ status: 'REQUESTED', at: NOW }],
      createdAt: NOW,
    };
    refunds.unshift(created);
    return { status: 201, json: envelope(created) };
  };

  server.use(
    http.post(`${API}/admin/auth/reauth`, async ({ request }) => {
      const body = (await record(request)) as { password?: string };
      if (body.password !== 'right one') {
        return bad(401, 'INVALID_CREDENTIALS', 'Password is incorrect.');
      }
      reauthNeeded = false;
      return HttpResponse.json(envelope({ reauthenticated: true }));
    }),

    http.get(`${API}/admin/orders/:orderId`, ({ request, params }) => {
      seen(request);
      const o = orders.find((x) => x.id === params.orderId);
      return o === undefined ? notFound('Order') : HttpResponse.json(envelope(orderView(o)));
    }),
    http.get(`${API}/admin/orders/:orderId/invoice`, ({ request }) => {
      seen(request);
      return new HttpResponse('%PDF-1.4 test', {
        status: 200,
        headers: { 'Content-Type': 'application/pdf' },
      });
    }),

    http.get(`${API}/admin/payments`, ({ request }) => {
      const p = seen(request).searchParams;
      const page = Number(p.get('page') ?? '1');
      const limit = Number(p.get('limit') ?? '25');
      const q = p.get('q');
      const from = p.get('from');
      const to = p.get('to');
      if (from !== null && to !== null && from > to) {
        return bad(422, 'VALIDATION_ERROR', 'One or more fields are invalid.', [
          { field: 'from', code: 'custom', message: '`from` must not be after `to`.' },
        ]);
      }
      const rows = payments.filter(
        (x) =>
          (q === null ||
            x.orderNumber.includes(q) ||
            x.providerPaymentId === q ||
            x.providerOrderId === q) &&
          (p.get('status') === null || x.status === p.get('status')) &&
          (p.get('method') === null || x.method === p.get('method')) &&
          (from === null || x.createdAt.slice(0, 10) >= from) &&
          (to === null || x.createdAt.slice(0, 10) <= to),
      );
      const items = rows.slice((page - 1) * limit, page * limit).map((x) => ({
        id: x.id,
        orderId: x.orderId,
        orderNumber: x.orderNumber,
        attemptNo: x.attemptNo,
        method: x.method,
        status: x.status,
        amount: x.amount,
        refundedAmount: x.refundedAmount,
        provider: x.provider,
        providerPaymentId: x.providerPaymentId,
        capturedAt: x.capturedAt,
        createdAt: x.createdAt,
      }));
      return HttpResponse.json(envelope(items, pageMeta(page, limit, rows.length)));
    }),
    http.get(`${API}/admin/payments/:paymentId`, ({ request, params }) => {
      seen(request);
      const x = payments.find((y) => y.id === params.paymentId);
      return x === undefined ? notFound('Payment') : HttpResponse.json(envelope(x));
    }),

    http.get(`${API}/admin/refunds`, ({ request }) => {
      const p = seen(request).searchParams;
      const page = Number(p.get('page') ?? '1');
      const limit = Number(p.get('limit') ?? '25');
      const q = p.get('q');
      const statuses = p.get('status')?.split(',');
      const rows = refunds.filter(
        (r) =>
          (q === null ||
            r.refundNumber.includes(q) ||
            r.orderNumber.includes(q) ||
            (r.providerRefundId ?? '').includes(q)) &&
          (statuses === undefined || statuses.includes(r.status)) &&
          (p.get('method') === null || r.method === p.get('method')) &&
          (p.get('orderId') === null || r.orderId === p.get('orderId')),
      );
      const items = rows.slice((page - 1) * limit, page * limit).map((r) => ({
        id: r.id,
        refundNumber: r.refundNumber,
        orderId: r.orderId,
        orderNumber: r.orderNumber,
        status: r.status,
        method: r.method,
        amount: r.amount,
        reasonCode: r.reason.code,
        requestedByType: r.requestedBy.type,
        createdAt: r.createdAt,
        completedAt: null,
      }));
      return HttpResponse.json(envelope(items, pageMeta(page, limit, rows.length)));
    }),
    http.get(`${API}/admin/refunds/:refundId`, ({ request, params }) => {
      seen(request);
      const r = findRefund(params.refundId);
      return r === undefined ? notFound('Refund') : HttpResponse.json(envelope(r));
    }),

    http.post(`${API}/admin/refunds`, ({ request }) => idempotent(request, false, create)),

    http.post(`${API}/admin/refunds/:refundId/approve`, ({ request, params }) =>
      idempotent(request, true, (body) => {
        const r = findRefund(params.refundId);
        if (r === undefined) return fail(404, 'NOT_FOUND', 'Refund not found.');
        if (r.status !== 'REQUESTED') {
          return fail(409, 'INVALID_STATE_TRANSITION', 'Only requested refunds can be approved.', [
            {
              field: 'status',
              code: 'INVALID_STATE_TRANSITION',
              message: 'Only requested refunds can be approved.',
            },
          ]);
        }
        const own = r.requestedBy.type === 'STAFF' && r.requestedBy.id === actor.id;
        if (own && !actor.isSuperadmin) {
          return fail(403, 'FORBIDDEN', 'You cannot approve a refund you requested.', [
            { code: 'SELF_APPROVAL', message: 'A different user must approve this refund.' },
          ]);
        }
        if (own && body.note === undefined) {
          return fail(422, 'VALIDATION_ERROR', 'A justification note is required.', [
            {
              field: 'note',
              code: 'JUSTIFICATION_REQUIRED',
              message: 'Superadmin self-approval requires a justification note.',
            },
          ]);
        }
        r.status = 'APPROVED';
        r.approvedBy = { id: actor.id, at: NOW };
        r.timeline.push({ status: 'APPROVED', at: NOW });
        if (r.orderId === ORDERS.main || r.orderId === ORDERS.cod) {
          r.creditNote = { id: uuid('54000000', 99), number: 'CN/2627/000099', issuedAt: NOW };
        }
        gatewayStep(r);
        return ok(r);
      }),
    ),

    http.post(`${API}/admin/refunds/:refundId/reject`, async ({ request, params }) => {
      const body = ((await record(request)) ?? {}) as { reason?: string };
      const r = findRefund(params.refundId);
      if (r === undefined) return notFound('Refund');
      if (r.status !== 'REQUESTED') return invalid('Only requested refunds can be rejected.');
      r.status = 'REJECTED';
      r.rejectedBy = { id: actor.id, at: NOW, reason: body.reason ?? null };
      r.timeline.push({ status: 'REJECTED', at: NOW });
      return HttpResponse.json(envelope(r));
    }),

    http.post(`${API}/admin/refunds/:refundId/retry`, ({ request, params }) =>
      idempotent(request, true, () => {
        const r = findRefund(params.refundId);
        if (r === undefined) return fail(404, 'NOT_FOUND', 'Refund not found.');
        if (r.status !== 'FAILED') {
          return fail(409, 'INVALID_STATE_TRANSITION', 'Only failed refunds can be retried.', [
            {
              field: 'status',
              code: 'INVALID_STATE_TRANSITION',
              message: 'Only failed refunds can be retried.',
            },
          ]);
        }
        if (r.retryCount >= 5) {
          return fail(409, 'CONFLICT', 'Retry limit reached; escalate to finance.', [
            { code: 'RETRY_LIMIT_REACHED', message: 'At most 5 retries.' },
          ]);
        }
        r.retryCount += 1;
        r.failureReason = null;
        if (r.method === 'ORIGINAL_PAYMENT_METHOD') gatewayStep(r);
        else {
          r.status = 'PROCESSING';
          r.timeline.push({ status: 'PROCESSING', at: NOW });
        }
        return ok(r);
      }),
    ),

    http.post(`${API}/admin/refunds/:refundId/complete`, ({ request, params }) =>
      idempotent(request, true, (body) => {
        const r = findRefund(params.refundId);
        if (r === undefined) return fail(404, 'NOT_FOUND', 'Refund not found.');
        if (Date.parse(String(body.transferredAt)) > Date.now()) {
          return fail(422, 'VALIDATION_ERROR', 'Transfer time cannot be in the future.', [
            { field: 'transferredAt', code: 'custom', message: 'Must not be in the future.' },
          ]);
        }
        const allowed: RefundStatus[] =
          r.method === 'BANK_TRANSFER' ? ['APPROVED', 'PROCESSING'] : ['PROCESSING'];
        if (!allowed.includes(r.status)) {
          return fail(
            409,
            'INVALID_STATE_TRANSITION',
            'This refund cannot be completed manually.',
            [
              {
                field: 'status',
                code: 'INVALID_STATE_TRANSITION',
                message: 'This refund cannot be completed manually.',
              },
            ],
          );
        }
        r.status = 'COMPLETED';
        r.payoutReference = String(body.utr);
        r.timeline.push({ status: 'COMPLETED', at: NOW });
        return ok(r);
      }),
    ),
  );
  return { orders, payments, refunds };
}

/**
 * The payment pages are not in the app's route tree yet, so tests mount them in a small tree of
 * their own, behind the same guards and inside the application's providers.
 */
export function renderPaymentPages(path: string, state?: unknown) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const guarded = (perm: string, children: RouteObject[]): RouteObject => ({
    element: createElement(RequirePermission, { perm }),
    children,
  });
  const routes: RouteObject[] = [
    { path: 'login', element: createElement('h1', null, 'Sign in') },
    {
      Component: RequireStaffAuth,
      children: [
        guarded('refunds.view', [
          { path: 'refunds', Component: RefundListPage },
          { path: 'refunds/:refundId', Component: RefundDetailPage },
        ]),
        guarded('refunds.create', [{ path: 'refunds/new', Component: CreateRefundPage }]),
        guarded('payments.view', [
          { path: 'payments', Component: PaymentListPage },
          { path: 'payments/:paymentId', Component: PaymentDetailPage },
        ]),
        { path: 'orders/:orderId', element: createElement('h1', null, 'Order page') },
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
