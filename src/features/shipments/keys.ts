/**
 * Query keys of the shipment screens. Every key starts with `admin` (PRIVATE_ROOT), so ending a
 * session drops them with the rest of the staff data.
 */
export const shipmentKeys = {
  all: () => ['admin', 'shipments'] as const,
  lists: () => ['admin', 'shipments', 'list'] as const,
  list: (query: object) => ['admin', 'shipments', 'list', query] as const,
  detail: (shipmentId: string) => ['admin', 'shipments', 'detail', shipmentId] as const,
};
