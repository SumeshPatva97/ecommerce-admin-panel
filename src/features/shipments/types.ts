/**
 * Admin shipment shapes — ecommerce-api `modules/shipping` (shipping.shipments.ts
 * `ShipmentListItemDto`, `ShipmentDetailDto`; shipping.schemas.ts; shipping.orders.ts
 * `SHIPMENT_TRANSITIONS`). Dates are ISO UTC.
 */

/** Prisma `ShipmentStatus`, in the order a parcel usually goes through them. */
export const SHIPMENT_STATUSES = [
  'PENDING',
  'READY_TO_SHIP',
  'SHIPPED',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_FAILED',
  'RTO_INITIATED',
  'RTO_DELIVERED',
  'CANCELLED',
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

/** Statuses meaning the parcel has left the warehouse (`DISPATCHED_STATUSES`). */
export const DISPATCHED: readonly ShipmentStatus[] = [
  'SHIPPED',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_FAILED',
  'RTO_INITIATED',
  'RTO_DELIVERED',
];

/** Courier and AWB can still change (shipping.shipments.ts `preDispatch`). */
export const PRE_DISPATCH: readonly ShipmentStatus[] = ['PENDING', 'READY_TO_SHIP'];

/** Who recorded a tracking event (Prisma `ActorType`). */
export type EventSource = 'CUSTOMER' | 'STAFF' | 'SYSTEM' | 'WEBHOOK';

export const SHIPMENT_PAGE_SIZE = 25;

export type ShipmentListQuery = {
  page: number;
  q?: string;
  status?: ShipmentStatus;
  courier?: string;
  orderId?: string;
  from?: string;
  to?: string;
};

export type ShipmentListItem = {
  id: string;
  shipmentNumber: string;
  order: { id: string; orderNumber: string };
  status: ShipmentStatus;
  courier: string | null;
  awb: string | null;
  trackingUrl: string | null;
  itemCount: number;
  shippedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
};

export type ShipmentItem = {
  orderItemId: string;
  productName: string;
  variantName: string | null;
  sku: string;
  quantity: number;
};

export type TrackingEvent = {
  id: string;
  status: ShipmentStatus;
  providerStatus: string | null;
  description: string | null;
  location: string | null;
  source: EventSource;
  at: string;
};

export type AdminShipment = {
  id: string;
  shipmentNumber: string;
  order: { id: string; orderNumber: string; status: string };
  status: ShipmentStatus;
  courier: string | null;
  /** The adapter the shipment was booked through (e.g. `mock`), or null for a manual one. */
  bookedVia: string | null;
  awb: string | null;
  trackingUrl: string | null;
  shippingMethod: { id: string; code: string; name: string } | null;
  items: ShipmentItem[];
  events: TrackingEvent[];
  allowedTransitions: ShipmentStatus[];
  shippedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
};

export type CreateShipmentBody = {
  orderId: string;
  /** Left out: every unshipped unit (the order must be packed). */
  items?: { orderItemId: string; quantity: number }[];
  courier?: string;
  awb?: string;
  createWithProvider: boolean;
  packageWeightGrams: number;
  dimensionsCm?: { l: number; w: number; h: number };
};

/** At least one of `status`, `awb`, `courier`; `note` goes to the audit log and the event. */
export type UpdateShipmentBody = {
  status?: ShipmentStatus;
  awb?: string;
  courier?: string;
  note?: string;
};

export type TrackingEventBody = {
  status: ShipmentStatus;
  location?: string;
  description: string;
  occurredAt: string;
};
