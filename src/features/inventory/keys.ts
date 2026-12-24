/**
 * Query keys of inventory and barcodes. Every key starts with `admin` (PRIVATE_ROOT), so signing
 * out drops them from the cache with the rest of the staff data.
 */
export const inventoryKeys = {
  all: () => ['admin', 'inventory'] as const,
  list: (query: object) => ['admin', 'inventory', 'list', query] as const,
  lookup: (code: string) => ['admin', 'inventory', 'lookup', code] as const,
  transactions: (variantId: string, query: object = {}) =>
    ['admin', 'inventory', 'transactions', variantId, query] as const,
  barcode: (variantId: string) => ['admin', 'inventory', 'barcode', variantId] as const,
};
