/**
 * `/admin/shipments` (ecommerce-api shipping.routes.ts `createShippingAdminRouter`). None of these
 * routes asks for re-authentication or an `Idempotency-Key` today; the screens still run every
 * change through `withReauth`, so a later `REAUTH_REQUIRED` is handled without a code change.
 */
import { api } from '@/lib/apiClient';
import type { PageMeta } from '@/types/api';

import {
  SHIPMENT_PAGE_SIZE,
  type AdminShipment,
  type CreateShipmentBody,
  type ShipmentListItem,
  type ShipmentListQuery,
  type TrackingEventBody,
  type UpdateShipmentBody,
} from './types';

export async function listShipments(query: ShipmentListQuery, signal?: AbortSignal) {
  const result = await api.get<ShipmentListItem[], PageMeta>('/admin/shipments', {
    params: { ...query, limit: SHIPMENT_PAGE_SIZE },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

export async function getShipment(shipmentId: string, signal?: AbortSignal) {
  return (await api.get<AdminShipment>(`/admin/shipments/${shipmentId}`, { signal })).data;
}

/** 201 with the whole shipment (`SHP-…`, `PENDING`, or `READY_TO_SHIP` when it has an AWB). */
export async function createShipment(body: CreateShipmentBody): Promise<AdminShipment> {
  return (await api.post<AdminShipment>('/admin/shipments', body)).data;
}

/** Status (following `allowedTransitions`), courier / AWB before dispatch, or a cancel. */
export async function updateShipment(
  shipmentId: string,
  body: UpdateShipmentBody,
): Promise<AdminShipment> {
  return (await api.patch<AdminShipment>(`/admin/shipments/${shipmentId}`, body)).data;
}

/** A manual tracking event (couriers without an integration); 201 with the whole shipment. */
export async function addTrackingEvent(
  shipmentId: string,
  body: TrackingEventBody,
): Promise<AdminShipment> {
  return (await api.post<AdminShipment>(`/admin/shipments/${shipmentId}/tracking-events`, body))
    .data;
}
