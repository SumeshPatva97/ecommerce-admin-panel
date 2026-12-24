/**
 * `/admin/inventory/*`, `/admin/barcodes/*` and `/admin/product-variants/:variantId/barcode`
 * (ecommerce-api `inventory.routes.ts`, `barcodes.routes.ts`). None of these routes asks for
 * re-authentication today; pages still send every change through `withReauth`, so a 403
 * `REAUTH_REQUIRED` would be handled if the API starts asking.
 */
import { api, apiDownload } from '@/lib/apiClient';
import type { PageMeta } from '@/types/api';

import type {
  InventoryItem,
  InventoryQuery,
  LabelPreview,
  LabelsBody,
  LookupResult,
  MovementBody,
  MovementResult,
  ThresholdResult,
  Transaction,
  TransactionsQuery,
} from './types';

/** 25 a page by default (the API's admin list size), at most 100. */
export async function listInventory(query: InventoryQuery, signal?: AbortSignal) {
  const result = await api.get<InventoryItem[], PageMeta>('/admin/inventory', {
    params: { limit: 25, ...query },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

/** Exact SKU or barcode, as a scanner types it. 404 when nothing matches. */
export async function lookupCode(code: string, signal?: AbortSignal): Promise<LookupResult> {
  return (await api.get<LookupResult>('/admin/inventory/lookup', { params: { sku: code }, signal }))
    .data;
}

/**
 * One movement for 1–500 variants, all or nothing. The key must be new for each attempt the
 * staff member makes: the API stores the answer (an error too) under it and replays it.
 */
export async function recordMovement(
  body: MovementBody,
  idempotencyKey: string,
): Promise<MovementResult> {
  return (await api.post<MovementResult>('/admin/inventory/movements', body, { idempotencyKey }))
    .data;
}

export async function listTransactions(
  variantId: string,
  query: TransactionsQuery,
  signal?: AbortSignal,
) {
  const result = await api.get<Transaction[], PageMeta>(
    `/admin/inventory/${variantId}/transactions`,
    { params: { limit: 25, ...query }, signal },
  );
  return { items: result.data, meta: result.meta };
}

/** `null` goes back to the global default. */
export async function updateThreshold(
  variantId: string,
  lowStockThreshold: number | null,
): Promise<ThresholdResult> {
  return (await api.patch<ThresholdResult>(`/admin/inventory/${variantId}`, { lowStockThreshold }))
    .data;
}

/** The variant's Code 128 as SVG text (it is not JSON, so it comes through `apiDownload`). */
export async function getBarcodeSvg(variantId: string): Promise<string> {
  const blob = await apiDownload(
    `/admin/product-variants/${variantId}/barcode?format=svg&height=12&includeText=true`,
  );
  return blob.text();
}

/** The preview takes the same body as the PDF, without the A4 start position. */
export async function previewLabels(body: LabelsBody): Promise<LabelPreview> {
  const preview = { layout: body.layout, items: body.items, fields: body.fields };
  return (await api.post<LabelPreview>('/admin/barcodes/preview', preview)).data;
}

/**
 * The label PDF. Printing also saves the SKU as the barcode of a variant that had none, and the
 * print is written to the audit log.
 */
export async function downloadLabels(body: LabelsBody): Promise<Blob> {
  return apiDownload('/admin/barcodes/labels', {
    method: 'POST',
    body:
      body.layout === 'A4_SHEET_65'
        ? body
        : { layout: body.layout, items: body.items, fields: body.fields },
    timeoutMs: 120_000,
  });
}

/** `labels-YYYYMMDD-HHmm.pdf` in India time, like the API's own file name. */
export function labelsFileName(now: Date): string {
  const ist = new Date(now.getTime() + 330 * 60_000).toISOString();
  return `labels-${ist.slice(0, 10).replace(/-/g, '')}-${ist.slice(11, 16).replace(':', '')}.pdf`;
}

/** An SVG string as an image address, so it is shown as a picture and never run as markup. */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
