/**
 * Small read-only lookups the product editor needs: categories (tree), a category's attribute
 * rules, brands, attributes and their values, HSN codes. Endpoints: ecommerce-api
 * categories/brands/attributes/tax routes. These overlap with `features/catalog` and
 * `features/tax` and are meant to be merged with them later.
 */
import { api } from '@/lib/apiClient';

import type {
  AttributeOption,
  AttributeValueOption,
  BrandOption,
  CategoryAttributeRule,
  CategoryNode,
  CategoryOption,
  HsnOption,
} from './types';

/** Whole category tree (not paginated; depth ≤ 3). Deleted categories are left out by the API. */
export async function getCategoryTree(signal?: AbortSignal): Promise<CategoryNode[]> {
  return (await api.get<CategoryNode[]>('/admin/categories', { params: { view: 'tree' }, signal }))
    .data;
}

/** The tree as indented options, parents before children, in the API's order. */
export function flattenCategories(nodes: readonly CategoryNode[], depth = 0): CategoryOption[] {
  return nodes.flatMap((node) => [
    {
      id: node.id,
      name: node.name,
      label: `${'— '.repeat(depth)}${node.name}${node.status === 'INACTIVE' ? ' (inactive)' : ''}`,
      status: node.status,
    },
    ...flattenCategories(node.children, depth + 1),
  ]);
}

export async function getCategoryAttributes(
  categoryId: string,
  signal?: AbortSignal,
): Promise<CategoryAttributeRule[]> {
  return (
    await api.get<{ categoryId: string; attributes: CategoryAttributeRule[] }>(
      `/admin/categories/${categoryId}/attributes`,
      { signal },
    )
  ).data.attributes;
}

/** First 100 brands by name (the API maximum per page). */
export async function listBrandOptions(signal?: AbortSignal): Promise<BrandOption[]> {
  return (
    await api.get<BrandOption[]>('/admin/brands', {
      params: { page: 1, limit: 100, sort: 'name' },
      signal,
    })
  ).data;
}

export async function listAttributeOptions(signal?: AbortSignal): Promise<AttributeOption[]> {
  return (
    await api.get<AttributeOption[]>('/admin/attributes', {
      params: { page: 1, limit: 100, sort: 'sortOrder' },
      signal,
    })
  ).data;
}

export async function listAttributeValues(
  attributeId: string,
  signal?: AbortSignal,
): Promise<AttributeValueOption[]> {
  return (
    await api.get<AttributeValueOption[]>(`/admin/attributes/${attributeId}/values`, {
      params: { page: 1, limit: 100, sort: 'sortOrder' },
      signal,
    })
  ).data;
}

export async function searchHsnCodes(q: string, signal?: AbortSignal): Promise<HsnOption[]> {
  return (
    await api.get<HsnOption[]>('/admin/tax/hsn-codes', {
      params: { page: 1, limit: 25, ...(q !== '' ? { q } : {}) },
      signal,
    })
  ).data;
}
