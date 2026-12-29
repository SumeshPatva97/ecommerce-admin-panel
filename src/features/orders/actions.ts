import { isApiError } from '@/lib/apiClient';

import { STATUS_TARGETS, type AdminOrder, type OrderStatus, type StatusTarget } from './types';

/** Staff may cancel directly only before SHIPPED (lib/orderStateMachine.ts `staffCanCancel`). */
const STAFF_CANCELLABLE: readonly OrderStatus[] = ['CONFIRMED', 'PROCESSING', 'PACKED'];

/** Payment states in which a cancellation creates a refund (orders.cancel.ts `PAID`). */
const PAID = new Set(['CAPTURED', 'PARTIALLY_REFUNDED']);

export type OrderActions = {
  statusTargets: StatusTarget[];
  canCancel: boolean;
  canDecideCancellation: boolean;
};

/**
 * What this staff member may do with the order now: the API's `allowedTransitions` limited to
 * the targets the status endpoint takes, and only with the permissions each route checks.
 * A pending cancellation request is decided with approve / reject, never with a status change.
 */
export function orderActions(order: AdminOrder, check: (perm: string) => boolean): OrderActions {
  const pendingRequest = order.status === 'CANCELLATION_REQUESTED';
  const statusTargets =
    check('orders.update') && !pendingRequest
      ? STATUS_TARGETS.filter((to) => order.allowedTransitions.includes(to))
      : [];
  return {
    statusTargets,
    canCancel:
      check('orders.update') &&
      check('orders.approve') &&
      STAFF_CANCELLABLE.includes(order.status) &&
      order.allowedTransitions.includes('CANCELLED'),
    canDecideCancellation: pendingRequest && check('orders.approve'),
  };
}

export const isPaid = (order: AdminOrder): boolean => PAID.has(order.paymentStatus);

/** Shipments that can carry the order onwards (not cancelled). */
export const liveShipments = (order: AdminOrder) =>
  order.shipments.filter((s) => s.status !== 'CANCELLED');

/** 409 `INVALID_STATE_TRANSITION`: someone moved the order after it was loaded. */
export const isStaleState = (error: unknown): boolean =>
  isApiError(error) && error.status === 409 && error.code === 'INVALID_STATE_TRANSITION';

export const STALE_MESSAGE =
  'This order changed meanwhile. The latest version is loaded now; check it and try again.';

/**
 * What to say after a 409 `INVALID_STATE_TRANSITION`. The API uses the same code when the order did
 * not move but the change is not possible (an item is in no shipment, a parcel has already left):
 * then its own reason is shown, because trying again would not help.
 */
export function conflictText(error: unknown, order: Pick<AdminOrder, 'status'>): string {
  if (!isApiError(error)) return STALE_MESSAGE;
  const refusedAsIs = error.details.some(
    (d) => d.code === 'ITEMS_NOT_IN_SHIPMENT' || d.meta?.['currentStatus'] === order.status,
  );
  return refusedAsIs ? error.message : STALE_MESSAGE;
}
