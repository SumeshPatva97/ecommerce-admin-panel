/**
 * `/admin/banners`, `/admin/cms/pages`, `/admin/cms/blocks` (ecommerce-api `cms.routes.ts`) and
 * `/admin/media/upload-signature` (purposes BANNER and CMS). None of these routes asks for
 * re-authentication today; pages still send changes through `withReauth`, so a 403
 * `REAUTH_REQUIRED` is handled if the API starts asking.
 */
import { api, ApiError } from '@/lib/apiClient';
import type { PageMeta } from '@/types/api';

import type {
  Banner,
  BannerBody,
  BannerPlacement,
  BannerState,
  BlockBody,
  BlockType,
  CmsBlock,
  CmsMediaPurpose,
  CmsPage,
  Deleted,
  PageBody,
  PageStatus,
  UploadSignature,
  ActiveStatus,
} from './types';

async function list<T>(path: string, query: object, signal?: AbortSignal) {
  const result = await api.get<T[], PageMeta>(path, { params: { limit: 25, ...query }, signal });
  return { items: result.data, meta: result.meta };
}

// Banners ---------------------------------------------------------------------------------------

/** Sorted by placement, then sort order, then newest. */
export type BannerQuery = {
  page?: number;
  limit?: number;
  placement?: BannerPlacement;
  state?: BannerState;
};

export function listBanners(query: BannerQuery = {}, signal?: AbortSignal) {
  return list<Banner>('/admin/banners', query, signal);
}

export async function getBanner(id: string, signal?: AbortSignal): Promise<Banner> {
  return (await api.get<Banner>(`/admin/banners/${id}`, { signal })).data;
}

export async function createBanner(body: BannerBody): Promise<Banner> {
  return (await api.post<Banner>('/admin/banners', body)).data;
}

export async function updateBanner(id: string, body: BannerBody): Promise<Banner> {
  return (await api.patch<Banner>(`/admin/banners/${id}`, body)).data;
}

/** A hard delete: banners have no restore. */
export async function deleteBanner(id: string): Promise<Deleted> {
  return (await api.delete<Deleted>(`/admin/banners/${id}`)).data;
}

// Pages -----------------------------------------------------------------------------------------

/** Newest change first; deleted pages are never listed. */
export type PageQuery = { page?: number; limit?: number; q?: string; status?: PageStatus };

export function listPages(query: PageQuery = {}, signal?: AbortSignal) {
  return list<CmsPage>('/admin/cms/pages', query, signal);
}

export async function getPage(id: string, signal?: AbortSignal): Promise<CmsPage> {
  return (await api.get<CmsPage>(`/admin/cms/pages/${id}`, { signal })).data;
}

export async function createPage(body: PageBody): Promise<CmsPage> {
  return (await api.post<CmsPage>('/admin/cms/pages', body)).data;
}

export async function updatePage(id: string, body: PageBody): Promise<CmsPage> {
  return (await api.patch<CmsPage>(`/admin/cms/pages/${id}`, body)).data;
}

/** A soft delete without a restore route; the slug stays taken. */
export async function deletePage(id: string): Promise<Deleted> {
  return (await api.delete<Deleted>(`/admin/cms/pages/${id}`)).data;
}

// Blocks ----------------------------------------------------------------------------------------

/** Sorted by placement, then sort order. */
export type BlockQuery = {
  page?: number;
  limit?: number;
  placement?: string;
  type?: BlockType;
  status?: ActiveStatus;
};

export function listBlocks(query: BlockQuery = {}, signal?: AbortSignal) {
  return list<CmsBlock>('/admin/cms/blocks', query, signal);
}

export async function getBlock(id: string, signal?: AbortSignal): Promise<CmsBlock> {
  return (await api.get<CmsBlock>(`/admin/cms/blocks/${id}`, { signal })).data;
}

export async function createBlock(body: BlockBody): Promise<CmsBlock> {
  return (await api.post<CmsBlock>('/admin/cms/blocks', body)).data;
}

export async function updateBlock(id: string, body: BlockBody): Promise<CmsBlock> {
  return (await api.patch<CmsBlock>(`/admin/cms/blocks/${id}`, body)).data;
}

/** A hard delete: blocks have no restore. */
export async function deleteBlock(id: string): Promise<Deleted> {
  return (await api.delete<Deleted>(`/admin/cms/blocks/${id}`)).data;
}

// Media -----------------------------------------------------------------------------------------

export const MEDIA_NOT_CONFIGURED = 'MEDIA_NOT_CONFIGURED';

/**
 * Signed direct upload (BACKEND_STRUCTURE.md §17): the API signs, the browser sends the file
 * straight to Cloudinary and gets the https address back. With the API's mock provider there is
 * nowhere to upload to. BANNER needs banners.create or .update; CMS needs cms.update.
 */
export async function uploadCmsImage(file: File, purpose: CmsMediaPurpose): Promise<string> {
  const signature = (
    await api.post<UploadSignature>('/admin/media/upload-signature', {
      purpose,
      fileName: file.name,
    })
  ).data;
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
    { secure_url?: string; error?: { message?: string } } | undefined;
  if (!response.ok || body?.secure_url === undefined) {
    throw new ApiError({
      status: 400,
      code: 'UPLOAD_FAILED',
      message: body?.error?.message ?? 'The image could not be uploaded.',
    });
  }
  return body.secure_url;
}
