import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { orderKeys } from '@/features/orders';

import { getShipment } from './api';
import { shipmentKeys } from './keys';
import type { AdminShipment } from './types';

export function useShipment(shipmentId: string) {
  return useQuery({
    queryKey: shipmentKeys.detail(shipmentId),
    queryFn: ({ signal }) => getShipment(shipmentId, signal),
  });
}

/**
 * The shipments of an order, in full (the order only lists them): needed to count the units that
 * are already in a shipment. Cancelled ones hold no units and are not loaded.
 */
export function useOrderShipments(shipments: readonly { id: string; status: string }[]) {
  const live = shipments.filter((s) => s.status !== 'CANCELLED');
  return useQueries({
    queries: live.map((s) => ({
      queryKey: shipmentKeys.detail(s.id),
      queryFn: ({ signal }: { signal: AbortSignal }) => getShipment(s.id, signal),
    })),
    combine: (results) => ({
      data: results.every((r) => r.isSuccess) ? results.map((r) => r.data) : undefined,
      isPending: results.some((r) => r.isPending),
      error: results.find((r) => r.isError)?.error ?? null,
      refetch: () => Promise.all(results.map((r) => r.refetch())),
    }),
  });
}

/**
 * Puts a fresh shipment into the cache. A shipment change can move its order too (status,
 * invoice, quantities shipped), so that order and the lists are marked stale as well.
 */
export function useShipmentCache() {
  const queryClient = useQueryClient();
  const touchOrder = (orderId: string) => {
    void queryClient.invalidateQueries({ queryKey: shipmentKeys.lists() });
    void queryClient.invalidateQueries({ queryKey: orderKeys.lists() });
    void queryClient.invalidateQueries({ queryKey: orderKeys.detail(orderId) });
  };
  return {
    set: (shipment: AdminShipment) => {
      queryClient.setQueryData(shipmentKeys.detail(shipment.id), shipment);
      touchOrder(shipment.order.id);
    },
    refresh: async (shipment: AdminShipment) => {
      touchOrder(shipment.order.id);
      await queryClient.invalidateQueries({ queryKey: shipmentKeys.detail(shipment.id) });
    },
  };
}
