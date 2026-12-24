import type { AdminOrder } from '@/features/orders';
import { isApiError } from '@/lib/apiClient';

import { DISPATCHED, PRE_DISPATCH, type AdminShipment, type ShipmentStatus } from './types';

export type ShipmentActions = {
  /** Status changes offered in "Change status" (the API's list, cancel left to its own button). */
  statusTargets: ShipmentStatus[];
  /** Dispatch statuses held back because the shipment has no AWB yet. */
  needsAwb: boolean;
  canCancel: boolean;
  canEditCourier: boolean;
  /** Statuses a manual tracking event may carry: the current one or a valid next one. */
  eventStatuses: ShipmentStatus[];
};

const NONE: ShipmentActions = {
  statusTargets: [],
  needsAwb: false,
  canCancel: false,
  canEditCourier: false,
  eventStatuses: [],
};

/**
 * What a staff member with `shipping.update` may do now. The first dispatch needs an AWB
 * (`AWB_REQUIRED`), so dispatch statuses wait for one. A tracking event never cancels: a cancel
 * goes through PATCH, which also cancels a courier booking first.
 */
export function shipmentActions(s: AdminShipment, canUpdate: boolean): ShipmentActions {
  if (!canUpdate) return NONE;
  const firstDispatchBlocked = s.awb === null && s.shippedAt === null;
  const forward = s.allowedTransitions.filter((to) => to !== 'CANCELLED');
  const statusTargets = forward.filter((to) => !(firstDispatchBlocked && DISPATCHED.includes(to)));
  return {
    statusTargets,
    needsAwb: statusTargets.length < forward.length,
    canCancel: s.allowedTransitions.includes('CANCELLED'),
    canEditCourier: PRE_DISPATCH.includes(s.status),
    eventStatuses:
      s.allowedTransitions.length === 0 ? [] : [s.status, ...statusTargets].filter(unique),
  };
}

const unique = <T>(value: T, index: number, list: readonly T[]) => list.indexOf(value) === index;

/** True when this change is the parcel's first move out of the warehouse. */
export const isFirstDispatch = (s: AdminShipment, to: ShipmentStatus): boolean =>
  DISPATCHED.includes(to) && s.shippedAt === null;

/**
 * 409 `INVALID_STATE_TRANSITION` or `CONFLICT`: the shipment moved after it was loaded (the API
 * says "The shipment changed meanwhile" or names the transition it refused).
 */
export const isStaleShipment = (error: unknown): boolean =>
  isApiError(error) &&
  error.status === 409 &&
  (error.code === 'INVALID_STATE_TRANSITION' || error.code === 'CONFLICT');

export const STALE_MESSAGE =
  'This shipment changed meanwhile. The latest version is loaded now; check it and try again.';

/** Order states in which a shipment may be created (`assertOrderShippable`). */
export const canShipOrder = (order: Pick<AdminOrder, 'status'>) =>
  order.status === 'PACKED' || order.status === 'PROCESSING';

export type LineLeft = {
  orderItemId: string;
  productName: string;
  variantName: string | null;
  sku: string;
  ordered: number;
  left: number;
};

/**
 * Units of each order line not yet in a shipment, as the API counts them (`planShipmentItems`):
 * quantity − cancelled − units in shipments that are not cancelled.
 */
export function unitsLeft(order: AdminOrder, shipments: readonly AdminShipment[]): LineLeft[] {
  const allocated = new Map<string, number>();
  for (const s of shipments) {
    if (s.status === 'CANCELLED') continue;
    for (const item of s.items) {
      allocated.set(item.orderItemId, (allocated.get(item.orderItemId) ?? 0) + item.quantity);
    }
  }
  return order.items.map((line) => ({
    orderItemId: line.id,
    productName: line.productName,
    variantName: line.variantName,
    sku: line.sku,
    ordered: line.quantity,
    left: Math.max(0, line.quantity - line.quantityCancelled - (allocated.get(line.id) ?? 0)),
  }));
}
