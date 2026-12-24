/**
 * `/admin/categories`, `/admin/brands`, `/admin/collections`, `/admin/attributes` and
 * `/admin/media/upload-signature` (ecommerce-api `*.routes.ts`). None of these routes asks for
 * re-authentication today; pages still send changes through `withReauth`, so a 403
 * `REAUTH_REQUIRED` would be handled if the API starts asking.
 */
import { api, ApiError } from '@/lib/apiClient';
import type { PageMeta } from '@/types/api';

import type {
  Attribute,
  AttributeBody,
  AttributeValue,
  AttributeValueBody,
  Brand,
  BrandBody,
  Category,
  CategoryAttributes,
  CategoryBody,
  CategoryDetail,
  CategoryRuleInput,
  CategoryTreeNode,
  Collection,
  CollectionBody,
  MediaPurpose,
  PickerProduct,
  StatusFilter,
  UploadSignature,
} from './types';

/** Common admin list query (catalog.schemas.ts `adminListQuery`): 25 per page, at most 100. */
export type MasterQuery = {
  page?: number;
  limit?: number;
  q?: string;
  status?: StatusFilter;
  sort?: string;
};

type Deleted = { id: string; deleted: true };

async function list<T>(path: string, query: object, signal?: AbortSignal) {
  const result = await api.get<T[], PageMeta>(path, { params: { limit: 25, ...query }, signal });
  return { items: result.data, meta: result.meta };
}

// Categories ------------------------------------------------------------------------------------

/**
 * The whole tree, not paginated. Without `status` it holds every live category (active and
 * inactive); a filtered tree shows a node whose parent is filtered out as a root.
 */
export async function listCategoryTree(
  query: { status?: StatusFilter } = {},
  signal?: AbortSignal,
): Promise<CategoryTreeNode[]> {
  return (
    await api.get<CategoryTreeNode[]>('/admin/categories', {
      params: { view: 'tree', ...query },
      signal,
    })
  ).data;
}

/** Flat, paginated list (search, a status, or the children of one parent: `parentId`/`root`). */
export function listCategories(
  query: MasterQuery & { parentId?: string } = {},
  signal?: AbortSignal,
) {
  return list<Category>('/admin/categories', { view: 'flat', ...query }, signal);
}

export async function getCategory(id: string, signal?: AbortSignal): Promise<CategoryDetail> {
  return (await api.get<CategoryDetail>(`/admin/categories/${id}`, { signal })).data;
}

export async function createCategory(body: CategoryBody): Promise<Category> {
  return (await api.post<Category>('/admin/categories', body)).data;
}

export async function updateCategory(id: string, body: Partial<CategoryBody>): Promise<Category> {
  return (await api.patch<Category>(`/admin/categories/${id}`, body)).data;
}

/** Refused (409 `IN_USE`) while it has sub-categories or products. */
export async function deleteCategory(id: string): Promise<Deleted> {
  return (await api.delete<Deleted>(`/admin/categories/${id}`)).data;
}

export async function restoreCategory(id: string): Promise<Category> {
  return (await api.post<Category>(`/admin/categories/${id}/restore`)).data;
}

/** The full new order of a parent's live sub-categories (`null` = top level). */
export async function reorderCategories(parentId: string | null, categoryIds: string[]) {
  return (
    await api.post<{ parentId: string | null; categoryIds: string[] }>(
      '/admin/categories/reorder',
      { parentId, categoryIds },
    )
  ).data;
}

/** Effective rules: this category's own plus those inherited from its ancestors. */
export async function getCategoryAttributes(
  id: string,
  signal?: AbortSignal,
): Promise<CategoryAttributes> {
  return (await api.get<CategoryAttributes>(`/admin/categories/${id}/attributes`, { signal })).data;
}

/** Replaces the category's own rules (inherited ones are set on the ancestor). */
export async function setCategoryAttributes(
  id: string,
  attributes: CategoryRuleInput[],
): Promise<CategoryAttributes> {
  return (await api.put<CategoryAttributes>(`/admin/categories/${id}/attributes`, { attributes }))
    .data;
}

// Brands ----------------------------------------------------------------------------------------

export function listBrands(query: MasterQuery = {}, signal?: AbortSignal) {
  return list<Brand>('/admin/brands', query, signal);
}

export async function getBrand(id: string, signal?: AbortSignal): Promise<Brand> {
  return (await api.get<Brand>(`/admin/brands/${id}`, { signal })).data;
}

export async function createBrand(body: BrandBody): Promise<Brand> {
  return (await api.post<Brand>('/admin/brands', body)).data;
}

export async function updateBrand(id: string, body: Partial<BrandBody>): Promise<Brand> {
  return (await api.patch<Brand>(`/admin/brands/${id}`, body)).data;
}

export async function deleteBrand(id: string): Promise<Deleted> {
  return (await api.delete<Deleted>(`/admin/brands/${id}`)).data;
}

export async function restoreBrand(id: string): Promise<Brand> {
  return (await api.post<Brand>(`/admin/brands/${id}/restore`)).data;
}

// Collections -----------------------------------------------------------------------------------

export function listCollections(query: MasterQuery = {}, signal?: AbortSignal) {
  return list<Collection>('/admin/collections', query, signal);
}

export async function getCollection(id: string, signal?: AbortSignal): Promise<Collection> {
  return (await api.get<Collection>(`/admin/collections/${id}`, { signal })).data;
}

export async function createCollection(body: CollectionBody): Promise<Collection> {
  return (await api.post<Collection>('/admin/collections', body)).data;
}

export async function updateCollection(
  id: string,
  body: Partial<CollectionBody>,
): Promise<Collection> {
  return (await api.patch<Collection>(`/admin/collections/${id}`, body)).data;
}

export async function deleteCollection(id: string): Promise<Deleted> {
  return (await api.delete<Deleted>(`/admin/collections/${id}`)).data;
}

export async function restoreCollection(id: string): Promise<Collection> {
  return (await api.post<Collection>(`/admin/collections/${id}/restore`)).data;
}

/** Replaces the members, in this order (manual sort, at most 500). */
export async function setCollectionProducts(id: string, productIds: string[]) {
  return (
    await api.put<{ collectionId: string; productIds: string[]; count: number }>(
      `/admin/collections/${id}/products`,
      { productIds, sortMode: 'MANUAL' },
    )
  ).data;
}

/** Products for the picker (`GET /admin/products`, needs `products.view`). */
export async function searchPickerProducts(
  query: { q?: string; collectionId?: string; page?: number; limit?: number },
  signal?: AbortSignal,
) {
  const result = await api.get<PickerProduct[], PageMeta>('/admin/products', {
    params: { limit: 20, ...query },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

/** Every member of a collection with its name (the API pages products by 100 at most). */
export async function listCollectionMembers(
  collectionId: string,
  signal?: AbortSignal,
): Promise<PickerProduct[]> {
  const out: PickerProduct[] = [];
  for (let page = 1; page <= 5; page += 1) {
    const { items, meta } = await searchPickerProducts({ collectionId, page, limit: 100 }, signal);
    out.push(...items);
    if (meta === undefined || page >= meta.totalPages) break;
  }
  return out;
}

// Attributes ------------------------------------------------------------------------------------

export type AttributeQuery = MasterQuery & {
  isVariantAxis?: 'true' | 'false';
  isFilterable?: 'true' | 'false';
};

export function listAttributes(query: AttributeQuery = {}, signal?: AbortSignal) {
  return list<Attribute>('/admin/attributes', query, signal);
}

export async function getAttribute(id: string, signal?: AbortSignal): Promise<Attribute> {
  return (await api.get<Attribute>(`/admin/attributes/${id}`, { signal })).data;
}

export async function createAttribute(body: AttributeBody): Promise<Attribute> {
  return (await api.post<Attribute>('/admin/attributes', body)).data;
}

export async function updateAttribute(
  id: string,
  body: Partial<Omit<AttributeBody, 'code'>>,
): Promise<Attribute> {
  return (await api.patch<Attribute>(`/admin/attributes/${id}`, body)).data;
}

export async function deleteAttribute(id: string): Promise<Deleted> {
  return (await api.delete<Deleted>(`/admin/attributes/${id}`)).data;
}

export async function restoreAttribute(id: string): Promise<Attribute> {
  return (await api.post<Attribute>(`/admin/attributes/${id}/restore`)).data;
}

export function listAttributeValues(
  attributeId: string,
  query: MasterQuery = {},
  signal?: AbortSignal,
) {
  return list<AttributeValue>(`/admin/attributes/${attributeId}/values`, query, signal);
}

export async function createAttributeValue(
  attributeId: string,
  body: AttributeValueBody,
): Promise<AttributeValue> {
  return (await api.post<AttributeValue>(`/admin/attributes/${attributeId}/values`, body)).data;
}

export async function updateAttributeValue(
  attributeId: string,
  valueId: string,
  body: Partial<AttributeValueBody>,
): Promise<AttributeValue> {
  return (
    await api.patch<AttributeValue>(`/admin/attributes/${attributeId}/values/${valueId}`, body)
  ).data;
}

/** Refused (409 `IN_USE`) while a product uses the value; deactivate it instead. */
export async function deleteAttributeValue(attributeId: string, valueId: string) {
  return (await api.delete<Deleted>(`/admin/attributes/${attributeId}/values/${valueId}`)).data;
}

// Media -----------------------------------------------------------------------------------------

export const MEDIA_NOT_CONFIGURED = 'MEDIA_NOT_CONFIGURED';

export async function getUploadSignature(body: {
  purpose: MediaPurpose;
  entityId?: string;
  fileName?: string;
}): Promise<UploadSignature> {
  return (await api.post<UploadSignature>('/admin/media/upload-signature', body)).data;
}

/**
 * Signed direct upload (BACKEND_STRUCTURE.md §17): the API signs, the browser sends the file
 * straight to Cloudinary. With the API's mock provider there is nowhere to upload to.
 */
export async function uploadImage(
  file: File,
  purpose: MediaPurpose,
  entityId?: string,
): Promise<{ url: string; publicId: string }> {
  const signature = await getUploadSignature({
    purpose,
    ...(entityId === undefined ? {} : { entityId }),
    fileName: file.name,
  });
  if (signature.mock) {
    throw new ApiError({
      status: 400,
      code: MEDIA_NOT_CONFIGURED,
      message: 'Image upload is not set up on the server yet. Paste an image address instead.',
    });
  }
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (signature.allowedFormats.length > 0 && !signature.allowedFormats.includes(extension)) {
    throw new ApiError({
      status: 400,
      code: 'UNSUPPORTED_FILE',
      message: `Use one of these formats: ${signature.allowedFormats.join(', ')}.`,
    });
  }
  if (file.size > signature.maxFileSizeBytes) {
    const mb = Math.round(signature.maxFileSizeBytes / (1024 * 1024));
    throw new ApiError({
      status: 400,
      code: 'FILE_TOO_LARGE',
      message: `The file is larger than ${mb} MB.`,
    });
  }
  const form = new FormData();
  form.append('file', file);
  for (const [key, value] of Object.entries(signature.uploadParams)) {
    form.append(key, String(value));
  }
  let response: Response;
  try {
    response = await fetch(signature.uploadUrl, { method: 'POST', body: form });
  } catch {
    throw new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'The upload failed.' });
  }
  const body = (await response.json().catch(() => undefined)) as
    { secure_url?: string; public_id?: string; error?: { message?: string } } | undefined;
  if (!response.ok || body?.secure_url === undefined || body.public_id === undefined) {
    throw new ApiError({
      status: 400,
      code: 'UPLOAD_FAILED',
      message: body?.error?.message ?? 'The image could not be uploaded.',
    });
  }
  return { url: body.secure_url, publicId: body.public_id };
}
