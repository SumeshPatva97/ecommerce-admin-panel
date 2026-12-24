/**
 * Query keys of the marketing screens. Every key starts with `admin` (PRIVATE_ROOT), so signing
 * out drops them from the cache with the rest of the staff data.
 */
export const marketingKeys = {
  all: () => ['admin', 'marketing'] as const,
  coupons: {
    all: () => ['admin', 'marketing', 'coupons'] as const,
    list: (query: object) => ['admin', 'marketing', 'coupons', 'list', query] as const,
    detail: (id: string) => ['admin', 'marketing', 'coupons', 'detail', id] as const,
    usage: (id: string, query: object) =>
      ['admin', 'marketing', 'coupons', 'usage', id, query] as const,
  },
  promotions: {
    all: () => ['admin', 'marketing', 'promotions'] as const,
    list: (query: object) => ['admin', 'marketing', 'promotions', 'list', query] as const,
    detail: (id: string) => ['admin', 'marketing', 'promotions', 'detail', id] as const,
  },
  lookups: {
    collections: () => ['admin', 'marketing', 'lookup', 'collections'] as const,
    products: (q: string) => ['admin', 'marketing', 'lookup', 'products', q] as const,
  },
};
