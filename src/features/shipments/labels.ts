import type { BadgeTone } from '@/components/ui/Badge';

import type { EventSource, ShipmentStatus } from './types';

export const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  PENDING: 'Pending',
  READY_TO_SHIP: 'Ready to ship',
  SHIPPED: 'Shipped',
  IN_TRANSIT: 'In transit',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  DELIVERY_FAILED: 'Delivery failed',
  RTO_INITIATED: 'Returning to us',
  RTO_DELIVERED: 'Returned to us',
  CANCELLED: 'Cancelled',
};

export const SHIPMENT_STATUS_TONES: Record<ShipmentStatus, BadgeTone> = {
  PENDING: 'muted',
  READY_TO_SHIP: 'info',
  SHIPPED: 'info',
  IN_TRANSIT: 'info',
  OUT_FOR_DELIVERY: 'info',
  DELIVERED: 'ok',
  DELIVERY_FAILED: 'danger',
  RTO_INITIATED: 'warn',
  RTO_DELIVERED: 'muted',
  CANCELLED: 'muted',
};

export const EVENT_SOURCE_LABELS: Record<EventSource, string> = {
  CUSTOMER: 'Customer',
  STAFF: 'Staff',
  SYSTEM: 'Courier update',
  WEBHOOK: 'Courier update',
};

/** What a status change does besides moving the shipment (shipping.shipments.ts `changeStatus`). */
export function statusConsequences(
  to: ShipmentStatus,
  firstDispatch: boolean,
  orderNumber: string,
): string[] {
  const lines = [`The shipment moves to ${SHIPMENT_STATUS_LABELS[to]}.`];
  if (firstDispatch) {
    lines.push(
      'Its items count as shipped and the customer gets a message with tracking details.',
      `Order ${orderNumber} moves to Shipped if it has not yet; the tax invoice is issued then.`,
    );
  }
  if (to === 'OUT_FOR_DELIVERY') {
    lines.push('The customer gets an out-for-delivery message.');
    if (!firstDispatch) lines.push(`Order ${orderNumber} moves to Out for delivery.`);
  }
  if (to === 'DELIVERED') {
    lines.push(
      `Order ${orderNumber} moves to Delivered once all its shipments are delivered and every item has shipped.`,
    );
  }
  return lines;
}
