/**
 * Query keys of the products screens. Every key starts with `admin`, like `qk` in
 * `lib/apiClient/queryKeys.ts`, so ending a session drops them too. (Kept here until the keys are
 * merged into `qk`.)
 */
export const productKeys = {
  all: () => ['admin', 'products'] as const,
  lists: () => ['admin', 'products', 'list'] as const,
  list: (query: object) => ['admin', 'products', 'list', query] as const,
  detail: (productId: string) => ['admin', 'products', 'detail', productId] as const,
};

export const lookupKeys = {
  categoryTree: () => ['admin', 'products-lookup', 'category-tree'] as const,
  categoryAttributes: (categoryId: string) =>
    ['admin', 'products-lookup', 'category-attributes', categoryId] as const,
  brands: () => ['admin', 'products-lookup', 'brands'] as const,
  attributes: () => ['admin', 'products-lookup', 'attributes'] as const,
  attributeValues: (attributeId: string) =>
    ['admin', 'products-lookup', 'attribute-values', attributeId] as const,
  hsnCodes: (q: string) => ['admin', 'products-lookup', 'hsn-codes', q] as const,
};

/** Lookups change rarely; five minutes keeps the editor quick. */
export const LOOKUP_STALE = 5 * 60_000;
