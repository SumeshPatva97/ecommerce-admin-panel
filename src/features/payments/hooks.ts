import { useQuery, useQueryClient } from '@tanstack/react-query';

import { orderKeys } from '@/features/orders';

import { getPayment, getRefund } from './api';
import { paymentKeys } from './keys';
import type { RefundDetail } from './types';

export function usePayment(paymentId: string) {
  return useQuery({
    queryKey: paymentKeys.payment(paymentId),
    queryFn: ({ signal }) => getPayment(paymentId, signal),
  });
}

export function useRefund(refundId: string) {
  return useQuery({
    queryKey: paymentKeys.refund(refundId),
    queryFn: ({ signal }) => getRefund(refundId, signal),
  });
}

/**
 * After a refund change: the fresh refund goes into the cache; refund lists, payments (refunded
 * amounts) and the order (its refunds, invoices and payment status) are marked stale.
 */
export function useRefundCache() {
  const queryClient = useQueryClient();
  const stale = (refund: { orderId: string }) => {
    void queryClient.invalidateQueries({ queryKey: paymentKeys.refundLists() });
    void queryClient.invalidateQueries({ queryKey: paymentKeys.payments() });
    void queryClient.invalidateQueries({ queryKey: orderKeys.detail(refund.orderId) });
    void queryClient.invalidateQueries({ queryKey: orderKeys.lists() });
  };
  return {
    set: (refund: RefundDetail) => {
      queryClient.setQueryData(paymentKeys.refund(refund.id), refund);
      stale(refund);
    },
    refresh: async (refund: RefundDetail) => {
      stale(refund);
      await queryClient.invalidateQueries({ queryKey: paymentKeys.refund(refund.id) });
    },
  };
}
