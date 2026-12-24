import { useQuery, useQueryClient } from '@tanstack/react-query';

import { getOrder } from './api';
import { orderKeys } from './keys';
import type { AdminOrder } from './types';

export function useOrder(orderId: string) {
  return useQuery({
    queryKey: orderKeys.detail(orderId),
    queryFn: ({ signal }) => getOrder(orderId, signal),
  });
}

/** Puts a fresh order into the cache, or reloads it, and marks the lists as stale. */
export function useOrderCache() {
  const queryClient = useQueryClient();
  return {
    set: (order: AdminOrder) => {
      queryClient.setQueryData(orderKeys.detail(order.id), order);
      void queryClient.invalidateQueries({ queryKey: orderKeys.lists() });
    },
    /** After a change whose answer is not the whole order (cancel, approve, note). */
    refresh: async (orderId: string) => {
      void queryClient.invalidateQueries({ queryKey: orderKeys.lists() });
      await queryClient.invalidateQueries({ queryKey: orderKeys.detail(orderId) });
    },
  };
}
