/**
 * Query keys of the catalog masters. Every key starts with `admin` (PRIVATE_ROOT), so signing out
 * drops them from the cache with the rest of the staff data.
 */
export const catalogKeys = {
  all: () => ['admin', 'catalog'] as const,
  categories: {
    all: () => ['admin', 'catalog', 'categories'] as const,
    tree: (query: object = {}) => ['admin', 'catalog', 'categories', 'tree', query] as const,
    list: (query: object) => ['admin', 'catalog', 'categories', 'list', query] as const,
    detail: (id: string) => ['admin', 'catalog', 'categories', 'detail', id] as const,
    attributes: (id: string) => ['admin', 'catalog', 'categories', 'attributes', id] as const,
  },
  brands: {
    all: () => ['admin', 'catalog', 'brands'] as const,
    list: (query: object) => ['admin', 'catalog', 'brands', 'list', query] as const,
    detail: (id: string) => ['admin', 'catalog', 'brands', 'detail', id] as const,
  },
  collections: {
    all: () => ['admin', 'catalog', 'collections'] as const,
    list: (query: object) => ['admin', 'catalog', 'collections', 'list', query] as const,
    detail: (id: string) => ['admin', 'catalog', 'collections', 'detail', id] as const,
    members: (id: string) => ['admin', 'catalog', 'collections', 'members', id] as const,
  },
  attributes: {
    all: () => ['admin', 'catalog', 'attributes'] as const,
    list: (query: object) => ['admin', 'catalog', 'attributes', 'list', query] as const,
    detail: (id: string) => ['admin', 'catalog', 'attributes', 'detail', id] as const,
    values: (id: string, query: object = {}) =>
      ['admin', 'catalog', 'attributes', 'values', id, query] as const,
  },
  productPicker: (q: string) => ['admin', 'catalog', 'product-picker', q] as const,
};
