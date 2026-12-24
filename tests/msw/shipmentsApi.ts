/**
 * A small in-memory API for the shipment screens. Shapes and rules follow ecommerce-api
 * `modules/shipping` (shipping.shipments.ts, shipping.schemas.ts, shipping.orders.ts
 * `SHIPMENT_TRANSITIONS`). `requireShipmentReauthOnce()` makes the next change answer 403
 * `REAUTH_REQUIRED` until `POST /admin/auth/reauth` gets "right one".
 */
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

import { AppProviders } from '@/app/App';
import type { AdminOrder, OrderLine, OrderStatus } from '@/features/orders';
import type { AdminShipment, ShipmentStatus } from '@/features/shipments';
import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { ShipmentCreatePage } from '@/routes/pages/shipments/ShipmentCreatePage';
import { ShipmentDetailPage } from '@/routes/pages/shipments/ShipmentDetailPage';
import { ShipmentListPage } from '@/routes/pages/shipments/ShipmentListPage';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';

const orderId = (n: number) => `50000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const lineId = (order: number, n: number) =>
  `51000000-0000-4000-8000-${String(order * 10 + n).padStart(12, '0')}`;
const shipmentId = (n: number) => `52000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const ORDERS = {
  /** Packed; only a cancelled shipment so far. */
  packed: orderId(1),
  /** Processing; one unit of its first line has shipped. */
  processing: orderId(2),
  confirmed: orderId(3),
  /** Packed; every unit is in a shipment already. */
  allShipped: orderId(4),
};

export const SHIPMENTS = {
  pending: shipmentId(1),
  ready: shipmentId(2),
  shipped: shipmentId(3),
  readyFull: shipmentId(4),
  delivered: shipmentId(5),
  cancelled: shipmentId(6),
};

export const LINES = {
  packedJhumkas: lineId(1, 1),
  packedNecklace: lineId(1, 2),
  processingJhumkas: lineId(2, 1),
  processingNecklace: lineId(2, 2),
};

const TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
  PENDING: ['READY_TO_SHIP', 'SHIPPED', 'CANCELLED'],
  READY_TO_SHIP: ['SHIPPED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
  SHIPPED: ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RTO_INITIATED'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RTO_INITIATED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED', 'RTO_INITIATED'],
  DELIVERY_FAILED: ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RTO_INITIATED'],
  RTO_INITIATED: ['RTO_DELIVERED'],
  RTO_DELIVERED: [],
  DELIVERED: [],
  CANCELLED: [],
};
const DISPATCHED: ShipmentStatus[] = [
  'SHIPPED',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_FAILED',
  'RTO_INITIATED',
  'RTO_DELIVERED',
];

const day = (d: number, time = '05:30') => `2026-12-${String(d).padStart(2, '0')}T${time}:00.000Z`;
const NOW = '2026-12-24T06:00:00.000Z';

function line(order: number, n: number, overrides: Partial<OrderLine> = {}): OrderLine {
  const zero = { rate: '0.00', amount: '0.00' };
  return {
    id: lineId(order, n),
    lineNo: n,
    productId: '34000000-0000-4000-8000-000000000001',
    variantId: '35000000-0000-4000-8000-000000000001',
    productName: n === 1 ? 'Kundan Pearl Jhumkas' : 'Temple Necklace',
    variantName: n === 1 ? 'Gold' : null,
    sku: n === 1 ? 'KPJ-001-GLD' : 'TN-1',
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
      cgst: zero,
      sgst: zero,
      utgst: zero,
      igst: zero,
      taxAmount: '0.00',
    },
    lineTotal: '1249.50',
    quantityShipped: 0,
    quantityCancelled: 0,
    quantityRefunded: 0,
    ...overrides,
  };
}

function makeOrder(n: number, status: OrderStatus, items: OrderLine[]): AdminOrder {
  const address = {
    fullName: 'Meera Iyer',
    phone: '9876543210',
    line1: '12 Lake View Road',
    city: 'Chennai',
    stateCode: 'TN',
    stateName: 'Tamil Nadu',
    pincode: '600001',
    country: 'IN',
  };
  const money = '2499.00';
  return {
    id: orderId(n),
    orderNumber: `ORD-261220-${String(n).padStart(5, '0')}`,
    customer: { id: 'c-1', name: 'Meera Iyer', email: 'meera@example.com', phone: null },
    status,
    paymentMethod: 'ONLINE',
    paymentStatus: 'CAPTURED',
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
    placedAt: day(20),
    confirmedAt: day(20),
    shippedAt: null,
    deliveredAt: null,
    cancellationRequestedAt: null,
    cancelledAt: null,
    cancellationReason: null,
    items,
    totals: {
      subtotal: money,
      itemDiscountTotal: '0.00',
      couponDiscountTotal: '0.00',
      shippingCharge: '0.00',
      shippingDiscount: '0.00',
      codCharge: '0.00',
      taxableTotal: money,
      cgstTotal: '0.00',
      sgstTotal: '0.00',
      utgstTotal: '0.00',
      igstTotal: '0.00',
      taxTotal: '0.00',
      roundOff: '0.00',
      grandTotal: money,
      refundedTotal: '0.00',
      pricesIncludeTax: true,
    },
    statusHistory: [],
    notes: [],
    payments: [],
    shipments: [],
    invoices: [],
    refunds: [],
    auditTrail: { entityType: 'Order', entityId: orderId(n) },
    allowedTransitions: [],
  };
}

function seedOrders(): AdminOrder[] {
  return [
    makeOrder(1, 'PACKED', [line(1, 1), line(1, 2, { quantity: 2 })]),
    makeOrder(2, 'PROCESSING', [
      line(2, 1, { quantity: 2, quantityShipped: 1 }),
      line(2, 2, { quantity: 1 }),
    ]),
    makeOrder(3, 'CONFIRMED', [line(3, 1)]),
    makeOrder(4, 'PACKED', [line(4, 1)]),
    makeOrder(11, 'PACKED', [line(11, 1)]),
    makeOrder(12, 'PACKED', [line(12, 1)]),
    makeOrder(13, 'DELIVERED', [line(13, 1)]),
  ];
}

type Spec = {
  n: number;
  order: number;
  status: ShipmentStatus;
  courier?: string | null;
  awb?: string | null;
  items: { line: OrderLine; quantity: number }[];
  created: string;
};

function makeShipment(spec: Spec, orders: AdminOrder[]): AdminShipment {
  const order = orders.find((o) => o.id === orderId(spec.order))!;
  const awb = spec.awb ?? null;
  const dispatched = DISPATCHED.includes(spec.status);
  return {
    id: shipmentId(spec.n),
    shipmentNumber: `SHP-261222-${String(spec.n).padStart(5, '0')}`,
    order: { id: order.id, orderNumber: order.orderNumber, status: order.status },
    status: spec.status,
    courier: spec.courier === undefined ? 'Delhivery' : spec.courier,
    bookedVia: null,
    awb,
    trackingUrl: awb === null ? null : `https://track.example.com/${awb}`,
    shippingMethod: { id: 'm-1', code: 'STANDARD', name: 'Standard delivery' },
    items: spec.items.map(({ line: l, quantity }) => ({
      orderItemId: l.id,
      productName: l.productName,
      variantName: l.variantName,
      sku: l.sku,
      quantity,
    })),
    events: [],
    allowedTransitions: [],
    shippedAt: dispatched ? day(22, '09:00') : null,
    deliveredAt: spec.status === 'DELIVERED' ? day(23, '12:00') : null,
    createdAt: spec.created,
  };
}

function seedShipments(orders: AdminOrder[]): AdminShipment[] {
  const lineOf = (order: number, n: number) =>
    orders.find((o) => o.id === orderId(order))!.items.find((l) => l.id === lineId(order, n))!;
  const list = [
    makeShipment(
      {
        n: 1,
        order: 11,
        status: 'PENDING',
        awb: null,
        items: [{ line: lineOf(11, 1), quantity: 1 }],
        created: day(23, '10:00'),
      },
      orders,
    ),
    makeShipment(
      {
        n: 2,
        order: 12,
        status: 'READY_TO_SHIP',
        awb: 'AWB123456',
        items: [{ line: lineOf(12, 1), quantity: 1 }],
        created: day(23, '09:00'),
      },
      orders,
    ),
    makeShipment(
      {
        n: 3,
        order: 2,
        status: 'SHIPPED',
        courier: 'Blue Dart',
        awb: 'BD9990001',
        items: [{ line: lineOf(2, 1), quantity: 1 }],
        created: day(22, '08:00'),
      },
      orders,
    ),
    makeShipment(
      {
        n: 4,
        order: 4,
        status: 'READY_TO_SHIP',
        awb: 'AWB444444',
        items: [{ line: lineOf(4, 1), quantity: 1 }],
        created: day(21, '08:00'),
      },
      orders,
    ),
    makeShipment(
      {
        n: 5,
        order: 13,
        status: 'DELIVERED',
        awb: 'AWB555555',
        items: [{ line: lineOf(13, 1), quantity: 1 }],
        created: day(20, '08:00'),
      },
      orders,
    ),
    makeShipment(
      {
        n: 6,
        order: 1,
        status: 'CANCELLED',
        awb: null,
        items: [{ line: lineOf(1, 1), quantity: 1 }],
        created: day(19, '08:00'),
      },
      orders,
    ),
  ];
  list[2]!.events = [
    {
      id: 'e-1',
      status: 'READY_TO_SHIP',
      providerStatus: null,
      description: 'Packed and labelled',
      location: null,
      source: 'STAFF',
      at: day(22, '08:30'),
    },
    {
      id: 'e-2',
      status: 'SHIPPED',
      providerStatus: 'PICKED_UP',
      description: 'Picked up by courier',
      location: 'Chennai hub',
      source: 'WEBHOOK',
      at: day(22, '09:00'),
    },
  ];
  return list;
}

let reauthNeeded = false;
export function requireShipmentReauthOnce(): void {
  reauthNeeded = true;
}

const bad = (
  status: number,
  code: string,
  message: string,
  details?: { field?: string; code: string; message: string }[],
) => HttpResponse.json(errorEnvelope(code, message, details), { status });

/** Registers the handlers with fresh data; returns the data so a test can change it. */
export function shipmentsApi() {
  reauthNeeded = false;
  const orders = seedOrders();
  const shipments = seedShipments(orders);
  let counter = 100;
  const find = (id: unknown) => shipments.find((s) => s.id === id);
  const detail = (s: AdminShipment): AdminShipment => ({
    ...s,
    allowedTransitions: [...TRANSITIONS[s.status]],
  });
  const listItem = (s: AdminShipment) => ({
    id: s.id,
    shipmentNumber: s.shipmentNumber,
    order: { id: s.order.id, orderNumber: s.order.orderNumber },
    status: s.status,
    courier: s.courier,
    awb: s.awb,
    trackingUrl: s.trackingUrl,
    itemCount: s.items.length,
    shippedAt: s.shippedAt,
    deliveredAt: s.deliveredAt,
    createdAt: s.createdAt,
  });
  const notFound = () => bad(404, 'NOT_FOUND', 'Shipment not found.');
  const awbTaken = (awb: string, courier: string | null, selfId?: string) =>
    shipments.some((s) => s.awb === awb && s.courier === courier && s.id !== selfId);
  const duplicateAwb = () =>
    bad(409, 'DUPLICATE_RESOURCE', 'This AWB is already used.', [
      {
        field: 'awb',
        code: 'DUPLICATE',
        message: 'This AWB is already used by another shipment of the same courier.',
      },
    ]);
  const moveTo = (s: AdminShipment, to: ShipmentStatus) => {
    if (DISPATCHED.includes(to) && s.shippedAt === null) s.shippedAt = NOW;
    if (to === 'DELIVERED') s.deliveredAt = NOW;
    s.status = to;
  };
  /** Runs a change, unless a re-authentication is due. */
  const change = async (
    request: Request,
    run: (body: Record<string, unknown>) => Response | Promise<Response>,
  ) => {
    const body = ((await record(request)) ?? {}) as Record<string, unknown>;
    if (reauthNeeded) {
      return bad(403, 'REAUTH_REQUIRED', 'Please confirm your password to continue.');
    }
    return run(body);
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
      if (o === undefined) return bad(404, 'NOT_FOUND', 'Order not found.');
      const own = shipments
        .filter((s) => s.order.id === o.id)
        .map((s) => ({
          id: s.id,
          shipmentNumber: s.shipmentNumber,
          status: s.status,
          courier: s.courier,
          awb: s.awb,
          trackingUrl: s.trackingUrl,
          shippedAt: s.shippedAt,
          deliveredAt: s.deliveredAt,
        }));
      return HttpResponse.json(envelope({ ...o, shipments: own }));
    }),

    http.get(`${API}/admin/shipments`, ({ request }) => {
      const url = seen(request);
      const p = url.searchParams;
      const page = Number(p.get('page') ?? '1');
      const limit = Number(p.get('limit') ?? '25');
      const q = p.get('q')?.toUpperCase();
      const courier = p.get('courier')?.toLowerCase();
      const rows = shipments
        .filter(
          (s) =>
            (p.get('status') === null || s.status === p.get('status')) &&
            (p.get('orderId') === null || s.order.id === p.get('orderId')) &&
            (courier === undefined || (s.courier ?? '').toLowerCase().includes(courier)) &&
            (p.get('from') === null || s.createdAt.slice(0, 10) >= p.get('from')!) &&
            (p.get('to') === null || s.createdAt.slice(0, 10) <= p.get('to')!) &&
            (q === undefined ||
              (s.awb ?? '').includes(q) ||
              s.shipmentNumber.includes(q) ||
              s.order.orderNumber.includes(q)),
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const slice = rows.slice((page - 1) * limit, page * limit);
      return HttpResponse.json(envelope(slice.map(listItem), pageMeta(page, limit, rows.length)));
    }),

    http.get(`${API}/admin/shipments/:shipmentId`, ({ request, params }) => {
      seen(request);
      const s = find(params.shipmentId);
      return s === undefined ? notFound() : HttpResponse.json(envelope(detail(s)));
    }),

    http.post(`${API}/admin/shipments`, ({ request }) =>
      change(request, (body) => {
        const o = orders.find((x) => x.id === body.orderId);
        if (o === undefined) return bad(404, 'NOT_FOUND', 'Order not found.');
        const requested = body.items as { orderItemId: string; quantity: number }[] | undefined;
        const allowed = requested === undefined ? ['PACKED'] : ['PACKED', 'PROCESSING'];
        if (!allowed.includes(o.status)) {
          return bad(409, 'INVALID_STATE_TRANSITION', 'The order must be packed first.');
        }
        const allocated = new Map<string, number>();
        for (const s of shipments.filter((x) => x.order.id === o.id && x.status !== 'CANCELLED')) {
          for (const it of s.items) {
            allocated.set(it.orderItemId, (allocated.get(it.orderItemId) ?? 0) + it.quantity);
          }
        }
        const left = (l: OrderLine) =>
          l.quantity - l.quantityCancelled - (allocated.get(l.id) ?? 0);
        const plan =
          requested ??
          o.items.filter((l) => left(l) > 0).map((l) => ({ orderItemId: l.id, quantity: left(l) }));
        for (const [index, item] of plan.entries()) {
          const l = o.items.find((x) => x.id === item.orderItemId)!;
          if (item.quantity > left(l)) {
            return bad(422, 'VALIDATION_ERROR', 'Too many units.', [
              {
                field: `items[${index}].quantity`,
                code: 'QUANTITY_EXCEEDS_UNSHIPPED',
                message: `Only ${left(l)} unit(s) are left to ship.`,
              },
            ]);
          }
        }
        if (plan.length === 0) {
          return bad(409, 'CONFLICT', 'Every item of this order is already in a shipment.');
        }
        const viaPartner = body.createWithProvider === true;
        const courier = viaPartner ? 'MockExpress' : String(body.courier);
        const awb = viaPartner ? 'MOCK0000123' : ((body.awb as string | undefined) ?? null);
        if (awb !== null && awbTaken(awb, courier)) return duplicateAwb();
        counter += 1;
        const created: AdminShipment = {
          id: shipmentId(counter),
          shipmentNumber: `SHP-261224-${String(counter).padStart(5, '0')}`,
          order: { id: o.id, orderNumber: o.orderNumber, status: o.status },
          status: awb === null ? 'PENDING' : 'READY_TO_SHIP',
          courier,
          bookedVia: viaPartner ? 'mock' : null,
          awb,
          trackingUrl: awb === null ? null : `https://track.example.com/${awb}`,
          shippingMethod: { id: 'm-1', code: 'STANDARD', name: 'Standard delivery' },
          items: plan.map((p) => {
            const l = o.items.find((x) => x.id === p.orderItemId)!;
            return {
              orderItemId: l.id,
              productName: l.productName,
              variantName: l.variantName,
              sku: l.sku,
              quantity: p.quantity,
            };
          }),
          events: [],
          allowedTransitions: [],
          shippedAt: null,
          deliveredAt: null,
          createdAt: NOW,
        };
        shipments.push(created);
        return HttpResponse.json(envelope(detail(created)), { status: 201 });
      }),
    ),

    http.patch(`${API}/admin/shipments/:shipmentId`, ({ request, params }) =>
      change(request, (body) => {
        const s = find(params.shipmentId);
        if (s === undefined) return notFound();
        const target = body.status as ShipmentStatus | undefined;
        const awb = body.awb as string | undefined;
        const courier = body.courier as string | undefined;
        if (
          target !== undefined &&
          target !== s.status &&
          !TRANSITIONS[s.status].includes(target)
        ) {
          return bad(
            409,
            'INVALID_STATE_TRANSITION',
            `Cannot move a ${s.status} shipment to ${target}.`,
          );
        }
        const preDispatch = s.status === 'PENDING' || s.status === 'READY_TO_SHIP';
        if ((awb !== undefined || courier !== undefined) && !preDispatch) {
          return bad(
            409,
            'INVALID_STATE_TRANSITION',
            'Courier and AWB cannot change after dispatch.',
          );
        }
        if (awb !== undefined || courier !== undefined) {
          const nextCourier = courier ?? s.courier;
          const nextAwb = awb ?? s.awb;
          if (nextAwb !== null && awbTaken(nextAwb, nextCourier, s.id)) return duplicateAwb();
          s.courier = nextCourier;
          s.awb = nextAwb;
          s.trackingUrl = nextAwb === null ? null : `https://track.example.com/${nextAwb}`;
          if (s.status === 'PENDING' && nextAwb !== null && target === undefined) {
            s.status = 'READY_TO_SHIP';
          }
        }
        if (target !== undefined && target !== s.status) {
          if (DISPATCHED.includes(target) && s.shippedAt === null && s.awb === null) {
            return bad(422, 'VALIDATION_ERROR', 'Add the AWB number first.', [
              {
                field: 'awb',
                code: 'AWB_REQUIRED',
                message: 'Add the AWB number before marking the shipment as shipped.',
              },
            ]);
          }
          s.events.push({
            id: `e-${++counter}`,
            status: target,
            providerStatus: null,
            description: (body.note as string | undefined) ?? 'Status updated by staff',
            location: null,
            source: 'STAFF',
            at: NOW,
          });
          moveTo(s, target);
        }
        return HttpResponse.json(envelope(detail(s)));
      }),
    ),

    http.post(`${API}/admin/shipments/:shipmentId/tracking-events`, ({ request, params }) =>
      change(request, (body) => {
        const s = find(params.shipmentId);
        if (s === undefined) return notFound();
        const status = body.status as ShipmentStatus;
        if (status !== s.status && !TRANSITIONS[s.status].includes(status)) {
          return bad(
            409,
            'INVALID_STATE_TRANSITION',
            `A ${status} event is not valid for a ${s.status} shipment.`,
          );
        }
        const at = String(body.occurredAt);
        const newest = s.events.every((e) => e.at <= at);
        s.events.push({
          id: `e-${++counter}`,
          status,
          providerStatus: null,
          description: String(body.description),
          location: (body.location as string | undefined) ?? null,
          source: 'STAFF',
          at,
        });
        s.events.sort((a, b) => a.at.localeCompare(b.at));
        if (newest && status !== s.status) moveTo(s, status);
        return HttpResponse.json(envelope(detail(s)), { status: 201 });
      }),
    ),
  );
  return { orders, shipments };
}

/**
 * The shipment pages are not in the app's route tree yet, so tests mount them in a small tree of
 * their own, behind the same guards and inside the application's providers.
 */
export function renderShipmentPages(path: string, state?: unknown) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const routes: RouteObject[] = [
    { path: 'login', element: createElement('h1', null, 'Sign in') },
    {
      Component: RequireStaffAuth,
      children: [
        {
          element: createElement(RequirePermission, { perm: 'shipping.view' }),
          children: [
            { path: 'shipments', Component: ShipmentListPage },
            { path: 'shipments/:shipmentId', Component: ShipmentDetailPage },
          ],
        },
        {
          element: createElement(RequirePermission, { perm: 'shipping.create' }),
          children: [{ path: 'shipments/new', Component: ShipmentCreatePage }],
        },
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
