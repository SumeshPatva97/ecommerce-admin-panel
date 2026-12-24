/**
 * Query keys of the payment and refund screens. Every key starts with `admin` (PRIVATE_ROOT), so
 * ending a session drops them with the rest of the staff data.
 */
export const paymentKeys = {
  payments: () => ['admin', 'payments'] as const,
  paymentList: (query: object) => ['admin', 'payments', 'list', query] as const,
  payment: (paymentId: string) => ['admin', 'payments', 'detail', paymentId] as const,
  refunds: () => ['admin', 'refunds'] as const,
  refundLists: () => ['admin', 'refunds', 'list'] as const,
  refundList: (query: object) => ['admin', 'refunds', 'list', query] as const,
  refund: (refundId: string) => ['admin', 'refunds', 'detail', refundId] as const,
};
