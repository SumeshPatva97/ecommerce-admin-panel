import { useQuery, useQueryClient } from '@tanstack/react-query';

import { usePermission } from '@/lib/permissions';

import { getProduct } from './api';
import { LOOKUP_STALE, lookupKeys, productKeys } from './keys';
import {
  flattenCategories,
  getCategoryAttributes,
  getCategoryTree,
  listAttributeOptions,
  listAttributeValues,
  listBrandOptions,
  searchHsnCodes,
} from './lookups';
import type { AdminProduct } from './types';

export function useProduct(productId: string) {
  return useQuery({
    queryKey: productKeys.detail(productId),
    queryFn: ({ signal }) => getProduct(productId, signal),
  });
}

/** Puts a fresh product into the cache and marks the lists as stale. */
export function useProductCache() {
  const queryClient = useQueryClient();
  return {
    set: (product: AdminProduct) => {
      queryClient.setQueryData(productKeys.detail(product.id), product);
      void queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
    /** After a change whose answer is not the whole product (variants, images, status). */
    refresh: async (productId: string) => {
      void queryClient.invalidateQueries({ queryKey: productKeys.lists() });
      await queryClient.invalidateQueries({ queryKey: productKeys.detail(productId) });
    },
    forget: (productId: string) => {
      queryClient.removeQueries({ queryKey: productKeys.detail(productId) });
      void queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
  };
}

/** Category options; needs `categories.view` (the query is off without it). */
export function useCategoryOptions() {
  const allowed = usePermission('categories.view');
  const query = useQuery({
    queryKey: lookupKeys.categoryTree(),
    queryFn: ({ signal }) => getCategoryTree(signal),
    staleTime: LOOKUP_STALE,
    enabled: allowed,
    select: (tree) => flattenCategories(tree),
  });
  return { allowed, ...query };
}

export function useCategoryAttributes(categoryId: string) {
  const allowed = usePermission('categories.view');
  return useQuery({
    queryKey: lookupKeys.categoryAttributes(categoryId),
    queryFn: ({ signal }) => getCategoryAttributes(categoryId, signal),
    staleTime: LOOKUP_STALE,
    enabled: allowed && categoryId !== '',
  });
}

export function useBrandOptions() {
  const allowed = usePermission('brands.view');
  const query = useQuery({
    queryKey: lookupKeys.brands(),
    queryFn: ({ signal }) => listBrandOptions(signal),
    staleTime: LOOKUP_STALE,
    enabled: allowed,
  });
  return { allowed, ...query };
}

export function useAttributeOptions() {
  const allowed = usePermission('attributes.view');
  const query = useQuery({
    queryKey: lookupKeys.attributes(),
    queryFn: ({ signal }) => listAttributeOptions(signal),
    staleTime: LOOKUP_STALE,
    enabled: allowed,
  });
  return { allowed, ...query };
}

export function useAttributeValues(attributeId: string) {
  const allowed = usePermission('attributes.view');
  return useQuery({
    queryKey: lookupKeys.attributeValues(attributeId),
    queryFn: ({ signal }) => listAttributeValues(attributeId, signal),
    staleTime: LOOKUP_STALE,
    enabled: allowed && attributeId !== '',
  });
}

export function useHsnCodes(q: string) {
  const allowed = usePermission('tax.view');
  const query = useQuery({
    queryKey: lookupKeys.hsnCodes(q),
    queryFn: ({ signal }) => searchHsnCodes(q, signal),
    staleTime: LOOKUP_STALE,
    enabled: allowed,
  });
  return { allowed, ...query };
}
