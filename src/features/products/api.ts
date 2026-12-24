/**
 * `/admin/products`, `/admin/product-variants`, `/admin/media/upload-signature`
 * (ecommerce-api products.routes.ts, media/index.ts). None of these routes asks for
 * re-authentication today; the screens still run changes through `withReauth`, so a later
 * `REAUTH_REQUIRED` from the API is handled without a code change.
 */
import { api } from '@/lib/apiClient';
import type { PageMeta } from '@/types/api';

import type {
  AdminProduct,
  AdminVariant,
  CreatedProduct,
  DuplicateCheck,
  GenerateBody,
  GenerateCommit,
  GeneratePreview,
  ProductImage,
  ProductListItem,
  ProductListQuery,
  ProductStatus,
  UploadSignature,
} from './types';
import { PRODUCT_PAGE_SIZE } from './types';

export async function listProducts(query: ProductListQuery, signal?: AbortSignal) {
  const result = await api.get<ProductListItem[], PageMeta & { sort?: string }>('/admin/products', {
    params: { ...query, limit: PRODUCT_PAGE_SIZE },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

export async function getProduct(productId: string, signal?: AbortSignal): Promise<AdminProduct> {
  return (await api.get<AdminProduct>(`/admin/products/${productId}`, { signal })).data;
}

export async function createProduct(body: object): Promise<CreatedProduct> {
  return (await api.post<CreatedProduct>('/admin/products', body)).data;
}

/** Partial update; `expectedUpdatedAt` makes the API refuse a stale write (409 `CONFLICT`). */
export async function updateProduct(
  productId: string,
  body: Record<string, unknown>,
  expectedUpdatedAt?: string,
): Promise<AdminProduct> {
  return (
    await api.patch<AdminProduct>(`/admin/products/${productId}`, {
      ...body,
      ...(expectedUpdatedAt !== undefined ? { expectedUpdatedAt } : {}),
    })
  ).data;
}

export async function changeProductStatus(productId: string, status: ProductStatus, reason = '') {
  return (
    await api.patch<{ id: string; status: ProductStatus; publishedAt: string | null }>(
      `/admin/products/${productId}/status`,
      { status, ...(reason.trim() !== '' ? { reason: reason.trim() } : {}) },
    )
  ).data;
}

/** Soft delete; the product's names, slug and SKUs stay reserved. */
export async function deleteProduct(productId: string) {
  return (await api.delete<{ id: string; deleted: true }>(`/admin/products/${productId}`)).data;
}

export async function checkDuplicate(
  query: {
    field: DuplicateCheck['field'];
    value: string;
    categoryId?: string;
    excludeId?: string;
  },
  signal?: AbortSignal,
): Promise<DuplicateCheck> {
  return (
    await api.get<DuplicateCheck>('/admin/products/check-duplicate', { params: query, signal })
  ).data;
}

// Variants ---------------------------------------------------------------------------------------

export async function addVariant(productId: string, body: object) {
  return (
    await api.post<{ id: string; sku: string; warnings: { code: string; message: string }[] }>(
      `/admin/products/${productId}/variants`,
      body,
    )
  ).data;
}

export async function updateVariant(
  variantId: string,
  body: Record<string, unknown>,
  expectedUpdatedAt?: string,
): Promise<AdminVariant> {
  return (
    await api.patch<AdminVariant>(`/admin/product-variants/${variantId}`, {
      ...body,
      ...(expectedUpdatedAt !== undefined ? { expectedUpdatedAt } : {}),
    })
  ).data;
}

export async function deleteVariant(variantId: string) {
  return (await api.delete<{ id: string; deleted: true }>(`/admin/product-variants/${variantId}`))
    .data;
}

export async function previewVariants(productId: string, body: GenerateBody) {
  return (
    await api.post<GeneratePreview>(`/admin/products/${productId}/variants/generate`, body, {
      params: { mode: 'preview' },
    })
  ).data;
}

export async function commitVariants(productId: string, body: GenerateBody) {
  return (
    await api.post<GenerateCommit>(`/admin/products/${productId}/variants/generate`, body, {
      params: { mode: 'commit' },
    })
  ).data;
}

// Images -----------------------------------------------------------------------------------------

export async function addImages(
  productId: string,
  images: {
    publicId: string;
    altText: string;
    variantId?: string | null;
    isPrimary?: boolean;
  }[],
) {
  return (
    await api.post<{ images: ProductImage[] }>(`/admin/products/${productId}/images`, { images })
  ).data;
}

export async function updateImage(
  productId: string,
  imageId: string,
  body: { altText?: string; variantId?: string | null; isPrimary?: true },
): Promise<ProductImage> {
  return (await api.patch<ProductImage>(`/admin/products/${productId}/images/${imageId}`, body))
    .data;
}

export async function deleteImage(productId: string, imageId: string) {
  return (
    await api.delete<{ id: string; deleted: true }>(
      `/admin/products/${productId}/images/${imageId}`,
    )
  ).data;
}

export async function reorderImages(productId: string, imageIds: string[]) {
  return (
    await api.put<{ images: ProductImage[] }>(`/admin/products/${productId}/images/order`, {
      imageIds,
    })
  ).data;
}

/** Signed direct-upload parameters for one product image (the secret never leaves the API). */
export async function getUploadSignature(
  productId: string,
  fileName: string,
): Promise<UploadSignature> {
  return (
    await api.post<UploadSignature>('/admin/media/upload-signature', {
      purpose: 'PRODUCT_IMAGE',
      entityId: productId,
      fileName: fileName.slice(0, 200),
    })
  ).data;
}
