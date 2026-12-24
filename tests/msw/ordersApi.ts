/**
 * A small in-memory API for the order screens. Shapes and rules follow ecommerce-api
 * `modules/orders` (orders.mapper.ts, orders.service.ts, orders.schemas.ts) and
 * `lib/orderStateMachine.ts`. `requireReauthOnce()` makes the next change answer 403
 * `REAUTH_REQUIRED` until `POST /admin/auth/reauth` gets "right one".
 */
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

import { AppProviders } from '@/app/App';
import type { AdminOrder, OrderLine, OrderStatus } from '@/features/orders';

import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { OrderDetailPage } from '@/routes/pages/orders/OrderDetailPage';
import { OrderListPage } from '@/routes/pages/orders/OrderListPage';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';

const id = (n: number) => `40000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const ORDER_IDS = {
  confirmed: id(1),
  processing: id(2),
  packed: id(3),
  packedNoAwb: id(4),
  requested: id(5),
  shipped: id(6),
  delivered: id(7),
  cancelled: id(8),
  failed: id(9),
};

const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING_PAYMENT: ['CONFIRMED', 'PAYMENT_FAILED'],
  PAYMENT_FAILED: ['PENDING_PAYMENT', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'CANCELLATION_REQUESTED', 'CANCELLED'],
  PROCESSING: ['PACKED', 'CANCELLATION_REQUESTED', 'CANCELLED'],
  PACKED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  DELIVERED: ['RETURN_REQUESTED'],
  CANCELLATION_REQUESTED: ['CANCELLED', 'PROCESSING'],
  CANCELLED: [],
  RETURN_REQUESTED: ['RETURNED'],
  RETURNED: [],
};

const placed = (day: number) => `2026-12-${String(day).padStart(2, '0')}T05:30:00.000Z`;
const NOW = '2026-12-24T06:00:00.000Z';

function line(n: number, overrides: Partial<OrderLine> = {}): OrderLine {
  const zero = { rate: '0.00', amount: '0.00' };
  return {
    id: `41000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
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
    unitPrice: '1249.50',
    promotionDiscount: '0.00',
    couponDiscount: '0.00',
    taxableValue: '1213.11',
    tax: {
      ratePercent: '3.00',
      cgst: { rate: '1.50', amount: '18.20' },
      sgst: { rate: '1.50', amount: '18.19' },
      utgst: zero,
      igst: zero,
      taxAmount: '36.39',
    },
    lineTotal: '1249.50',
    quantityShipped: 0,
    quantityCancelled: 0,
    quantityRefunded: 0,
    ...overrides,
  };
}

type Spec = {
  n: number;
  status: OrderStatus;
  method?: 'ONLINE' | 'COD';
  payment?: AdminOrder['paymentStatus'];
  total?: string;
  day?: number;
  name?: string;
  email?: string;
};

function makeOrder(spec: Spec): AdminOrder {
  const method = spec.method ?? 'ONLINE';
  const total = spec.total ?? '2499.00';
  const orderNumber = `ORD-2612${String(spec.day ?? 20).padStart(2, '0')}-${String(spec.n).padStart(5, '0')}`;
  const address = {
    fullName: spec.name ?? 'Meera Iyer',
    phone: '9876543210',
    line1: '12 Lake View Road',
    line2: null,
    landmark: null,
    city: 'Chennai',
    district: null,
    stateCode: 'TN',
    stateName: 'Tamil Nadu',
    pincode: '600001',
    country: 'IN',
  };
  return {
    id: id(spec.n),
    orderNumber,
    customer: {
      id: `42000000-0000-4000-8000-${String(spec.n).padStart(12, '0')}`,
      name: spec.name ?? 'Meera Iyer',
      email: spec.email ?? 'meera@example.com',
      phone: '9876543210',
    },
    status: spec.status,
    paymentMethod: method,
    paymentStatus: spec.payment ?? (method === 'COD' ? 'PENDING' : 'CAPTURED'),
    currency: 'INR',
    supplyType: 'INTER_STATE',
    placeOfSupplyStateCode: '33',
    buyerGstin: null,
    buyerLegalName: null,
    couponCode: null,
    shippingMethod: 'Standard delivery',
    customerNote: null,
    billingAddress: address,
    shippingAddress: address,
    placedAt: placed(spec.day ?? 20),
    confirmedAt: placed(spec.day ?? 20),
    shippedAt: null,
    deliveredAt: null,
    cancellationRequestedAt: null,
    cancelledAt: null,
    cancellationReason: null,
    items: [line(1), line(2, { productName: 'Temple Necklace', variantName: null, sku: 'TN-1' })],
    totals: {
      subtotal: total,
      itemDiscountTotal: '0.00',
      couponDiscountTotal: '0.00',
      shippingCharge: '0.00',
      shippingDiscount: '0.00',
      codCharge: '0.00',
      taxableTotal: '2426.21',
      cgstTotal: '0.00',
      sgstTotal: '0.00',
      utgstTotal: '0.00',
      igstTotal: '72.79',
      taxTotal: '72.79',
      roundOff: '0.00',
      grandTotal: total,
      refundedTotal: '0.00',
      pricesIncludeTax: true,
    },
    statusHistory: [
      {
        id: `43000000-0000-4000-8000-${String(spec.n).padStart(12, '0')}`,
        fromStatus: 'PENDING_PAYMENT',
        toStatus: 'CONFIRMED',
        note: null,
        isCustomerVisible: true,
        actor: { type: 'WEBHOOK', userId: null },
        at: placed(spec.day ?? 20),
      },
    ],
    notes: [],
    payments:
      method === 'ONLINE'
        ? [
            {
              id: `44000000-0000-4000-8000-${String(spec.n).padStart(12, '0')}`,
              attemptNo: 1,
              method: 'ONLINE',
              status: spec.payment ?? 'CAPTURED',
              provider: 'RAZORPAY',
              providerPaymentId: 'pay_test_1',
              amount: total,
              amountRefunded: '0.00',
              capturedAt: placed(spec.day ?? 20),
              failedAt: null,
              createdAt: placed(spec.day ?? 20),
              transactions: [],
            },
          ]
        : [],
    shipments: [],
    invoices: [],
    refunds: [],
    auditTrail: { entityType: 'Order', entityId: id(spec.n) },
    allowedTransitions: [],
  };
}

function seed(): AdminOrder[] {
  const orders = [
    makeOrder({ n: 1, status: 'CONFIRMED', day: 23 }),
    makeOrder({
      n: 2,
      status: 'PROCESSING',
      method: 'COD',
      total: '899.00',
      day: 22,
      name: 'Kabir Shah',
      email: 'kabir@example.com',
    }),
    makeOrder({ n: 3, status: 'PACKED', day: 21 }),
    makeOrder({ n: 4, status: 'PACKED', day: 21 }),
    makeOrder({ n: 5, status: 'CANCELLATION_REQUESTED', day: 20 }),
    makeOrder({ n: 6, status: 'SHIPPED', day: 19, total: '15999.00' }),
    makeOrder({ n: 7, status: 'DELIVERED', day: 18 }),
    makeOrder({ n: 8, status: 'CANCELLED', day: 17 }),
    makeOrder({ n: 9, status: 'PAYMENT_FAILED', payment: 'FAILED', day: 16 }),
  ];
  for (let n = 10; n <= 27; n += 1) {
    orders.push(makeOrder({ n, status: 'DELIVERED', day: 1 + (n % 15), total: `${n * 100}.00` }));
  }
  const shipment = (n: number, awb: string | null) => ({
    id: `45000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    shipmentNumber: `SHP-${String(n).padStart(5, '0')}`,
    status: 'READY_TO_SHIP',
    courier: awb === null ? null : 'Delhivery',
    awb,
    trackingUrl: null,
    shippedAt: null,
    deliveredAt: null,
  });
  orders[2]!.shipments = [shipment(3, 'AWB123456')];
  orders[3]!.shipments = [shipment(4, null)];
  orders[4]!.cancellationRequestedAt = placed(21);
  orders[5]!.shipments = [
    {
      ...shipment(6, 'AWB999'),
      status: 'SHIPPED',
      trackingUrl: 'https://track.example.com/AWB999',
      shippedAt: placed(20),
    },
  ];
  orders[5]!.shippedAt = placed(20);
  orders[5]!.invoices = [
    {
      id: '46000000-0000-4000-8000-000000000001',
      invoiceNumber: 'INV/2627/000001',
      type: 'TAX_INVOICE',
      issuedAt: placed(20),
    },
  ];
  return orders;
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

const STAFF = { type: 'STAFF' as const, userId: 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa' };

/** Registers the handlers with fresh data; returns the data so a test can change it. */
export function ordersApi() {
  reauthNeeded = false;
  const orders = seed();
  let counter = 0;
  const nextId = () => `47000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
  const find = (orderId: unknown) => orders.find((o) => o.id === orderId);
  const detail = (o: AdminOrder): AdminOrder => ({
    ...o,
    allowedTransitions: [...TRANSITIONS[o.status]],
  });
  const listItem = (o: AdminOrder) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    customer: { id: o.customer.id, name: o.customer.name, email: o.customer.email },
    status: o.status,
    paymentStatus: o.paymentStatus,
    paymentMethod: o.paymentMethod,
    grandTotal: o.totals.grandTotal,
    itemCount: o.items.length,
    placedAt: o.placedAt,
    shippingCity: 'Chennai',
    shippingStateCode: 'TN',
  });
  const notFound = () => bad(404, 'NOT_FOUND', 'Order not found.');
  const invalid = (message: string) =>
    bad(409, 'INVALID_STATE_TRANSITION', message, [
      { field: 'status', code: 'INVALID_STATE_TRANSITION', message },
    ]);
  const move = (o: AdminOrder, to: OrderStatus, note: string | null) => {
    o.statusHistory.push({
      id: nextId(),
      fromStatus: o.status,
      toStatus: to,
      note,
      isCustomerVisible: true,
      actor: STAFF,
      at: NOW,
    });
    o.status = to;
  };
  const cancel = (o: AdminOrder, reason: string, initiate: boolean) => {
    move(o, 'CANCELLED', reason);
    o.cancelledAt = NOW;
    o.cancellationReason = reason;
    const paid = o.paymentStatus === 'CAPTURED';
    const refund =
      paid && initiate
        ? {
            id: nextId(),
            refundNumber: 'RF-2627-000001',
            status: 'REQUESTED',
            amount: o.totals.grandTotal,
            method: 'ORIGINAL_PAYMENT_METHOD',
          }
        : null;
    if (refund !== null) o.refunds.push({ ...refund, createdAt: NOW });
    return {
      orderNumber: o.orderNumber,
      previousStatus: o.statusHistory.at(-1)?.fromStatus,
      status: 'CANCELLED',
      cancelledAt: NOW,
      stock: { restored: true, transactionType: 'CANCELLATION_RESTORE' },
      coupon: null,
      refund,
      creditNote: null,
    };
  };
  /** Runs a change, unless a re-authentication is due. */
  const change = async (
    request: Request,
    orderId: unknown,
    run: (o: AdminOrder, body: Record<string, unknown>) => Response,
  ) => {
    const body = ((await record(request)) ?? {}) as Record<string, unknown>;
    if (reauthNeeded) {
      return bad(403, 'REAUTH_REQUIRED', 'Please confirm your password to continue.');
    }
    const o = find(orderId);
    return o === undefined ? notFound() : run(o, body);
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

    http.get(`${API}/admin/orders`, ({ request }) => {
      const url = seen(request);
      const p = url.searchParams;
      const page = Number(p.get('page') ?? '1');
      const limit = Number(p.get('limit') ?? '25');
      const statuses = p.get('status')?.split(',');
      const q = p.get('q')?.toLowerCase();
      let rows = orders.filter(
        (o) =>
          (statuses === undefined || statuses.includes(o.status)) &&
          (p.get('paymentStatus') === null || o.paymentStatus === p.get('paymentStatus')) &&
          (p.get('paymentMethod') === null || o.paymentMethod === p.get('paymentMethod')) &&
          (p.get('from') === null || o.placedAt.slice(0, 10) >= p.get('from')!) &&
          (p.get('to') === null || o.placedAt.slice(0, 10) <= p.get('to')!) &&
          (p.get('minTotal') === null ||
            Number(o.totals.grandTotal) >= Number(p.get('minTotal'))) &&
          (p.get('maxTotal') === null ||
            Number(o.totals.grandTotal) <= Number(p.get('maxTotal'))) &&
          (q === undefined ||
            o.orderNumber.toLowerCase().includes(q) ||
            o.customer.email.includes(q) ||
            o.items.some((i) => i.sku.toLowerCase().includes(q))),
      );
      const sort = p.get('sort') ?? '-placedAt';
      rows = [...rows].sort((a, b) =>
        sort === 'placedAt'
          ? a.placedAt.localeCompare(b.placedAt)
          : sort === '-grandTotal'
            ? Number(b.totals.grandTotal) - Number(a.totals.grandTotal)
            : b.placedAt.localeCompare(a.placedAt),
      );
      const slice = rows.slice((page - 1) * limit, page * limit);
      return HttpResponse.json(envelope(slice.map(listItem), pageMeta(page, limit, rows.length)));
    }),

    http.get(`${API}/admin/orders/:orderId`, ({ request, params }) => {
      seen(request);
      const o = find(params.orderId);
      return o === undefined ? notFound() : HttpResponse.json(envelope(detail(o)));
    }),

    http.post(`${API}/admin/orders/:orderId/status`, ({ request, params }) =>
      change(request, params.orderId, (o, body) => {
        const target = body.status as OrderStatus;
        if (!TRANSITIONS[o.status].includes(target)) {
          return invalid(`The order cannot move from ${o.status} to ${target}.`);
        }
        if (target === 'SHIPPED' || target === 'OUT_FOR_DELIVERY') {
          const live = o.shipments.filter((s) => s.status !== 'CANCELLED');
          const shipment =
            body.shipmentId === undefined ? live[0] : live.find((s) => s.id === body.shipmentId);
          if (target === 'SHIPPED' && (shipment?.awb ?? null) === null) {
            return bad(422, 'VALIDATION_ERROR', 'Shipping requires a shipment with an AWB.', [
              {
                field: 'shipmentId',
                code: 'AWB_REQUIRED',
                message: 'Create a shipment with an AWB before marking the order shipped.',
              },
            ]);
          }
        }
        move(o, target, typeof body.note === 'string' ? body.note : null);
        if (target === 'SHIPPED') {
          o.shippedAt = NOW;
          o.invoices.push({
            id: nextId(),
            invoiceNumber: 'INV/2627/000002',
            type: 'TAX_INVOICE',
            issuedAt: NOW,
          });
        }
        if (target === 'DELIVERED') o.deliveredAt = NOW;
        return HttpResponse.json(envelope(detail(o)));
      }),
    ),

    http.post(`${API}/admin/orders/:orderId/cancel`, ({ request, params }) =>
      change(request, params.orderId, (o, body) => {
        if (!['CONFIRMED', 'PROCESSING', 'PACKED'].includes(o.status)) {
          return invalid('This order can no longer be cancelled.');
        }
        const refund = (body.refund ?? { initiate: true }) as { initiate?: boolean };
        return HttpResponse.json(
          envelope(cancel(o, String(body.comment), refund.initiate !== false)),
        );
      }),
    ),

    http.post(`${API}/admin/orders/:orderId/cancellation/approve`, ({ request, params }) =>
      change(request, params.orderId, (o, body) => {
        if (o.status !== 'CANCELLATION_REQUESTED') {
          return invalid('There is no pending cancellation request for this order.');
        }
        const refund = (body.refund ?? { initiate: true }) as { initiate?: boolean };
        return HttpResponse.json(
          envelope(
            cancel(o, String(body.comment ?? 'Customer request'), refund.initiate !== false),
          ),
        );
      }),
    ),

    http.post(`${API}/admin/orders/:orderId/cancellation/reject`, ({ request, params }) =>
      change(request, params.orderId, (o, body) => {
        if (o.status !== 'CANCELLATION_REQUESTED') {
          return invalid('There is no pending cancellation request for this order.');
        }
        move(o, 'PROCESSING', String(body.reason));
        return HttpResponse.json(envelope(detail(o)));
      }),
    ),

    http.post(`${API}/admin/orders/:orderId/notes`, ({ request, params }) =>
      change(request, params.orderId, (o, body) => {
        const note = {
          id: nextId(),
          note: String(body.note),
          visibility: 'INTERNAL' as const,
          actor: STAFF,
          at: NOW,
        };
        o.notes.push(note);
        return HttpResponse.json(envelope(note), { status: 201 });
      }),
    ),

    http.get(`${API}/admin/orders/:orderId/invoice`, ({ request, params }) => {
      const url = seen(request);
      const o = find(params.orderId);
      const doc = o?.invoices.find(
        (i) =>
          i.type === url.searchParams.get('type') &&
          i.invoiceNumber === url.searchParams.get('invoiceNumber'),
      );
      if (doc === undefined) {
        return bad(404, 'NOT_FOUND', 'Invoice will be available once your order ships.');
      }
      return new HttpResponse('%PDF-1.4 test', {
        status: 200,
        headers: { 'Content-Type': 'application/pdf' },
      });
    }),
  );
  return orders;
}

/**
 * The order pages are not in the app's route tree yet, so tests mount them in a small tree of
 * their own, behind the same guards and inside the application's providers.
 */
export function renderOrderPages(path: string, state?: unknown) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const routes: RouteObject[] = [
    { path: 'login', element: createElement('h1', null, 'Sign in') },
    {
      Component: RequireStaffAuth,
      children: [
        {
          element: createElement(RequirePermission, { perm: 'orders.view' }),
          children: [
            { path: 'orders', Component: OrderListPage },
            { path: 'orders/:orderId', Component: OrderDetailPage },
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
