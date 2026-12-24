import { useQuery, useQueryClient } from '@tanstack/react-query';

import { getCustomer } from './api';
import { customerKeys } from './keys';

export function useCustomer(customerId: string) {
  return useQuery({
    queryKey: customerKeys.detail(customerId),
    queryFn: ({ signal }) => getCustomer(customerId, signal),
  });
}

/** After a change: reload the customer and mark the lists as stale. */
export function useCustomerCache() {
  const queryClient = useQueryClient();
  return {
    refresh: async (customerId: string) => {
      void queryClient.invalidateQueries({ queryKey: customerKeys.lists() });
      await queryClient.invalidateQueries({ queryKey: customerKeys.detail(customerId) });
    },
  };
}
