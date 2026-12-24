/**
 * `/admin/tax/*` (ecommerce-api tax.routes.ts). Reading needs `tax.view`; every change
 * (`tax.create|update|delete`, rates, HSN codes, assignments and GST settings) is a critical
 * operation — the API may answer 403 `REAUTH_REQUIRED`, so callers wrap these in `withReauth`.
 */
import { api } from '@/lib/apiClient';
import type { PageMeta } from '@/types/api';

import type {
  HsnCode,
  SellerAddress,
  ShippingTreatment,
  InvoiceTrigger,
  TargetType,
  TaxAssignment,
  TaxPreview,
  TaxRate,
  TaxSettings,
  TaxStatus,
} from './types';

const LIMIT = 25;
type Deleted = { id: string; deleted: true };

// Rates -----------------------------------------------------------------------------------------

export type RateQuery = { page: number; q?: string; status?: TaxStatus; limit?: number };

export async function listRates(query: RateQuery, signal?: AbortSignal) {
  const result = await api.get<TaxRate[], PageMeta>('/admin/tax/rates', {
    params: { limit: LIMIT, ...query },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

/** Active rates for a picker (the API's maximum page is 100). */
export async function listActiveRates(signal?: AbortSignal): Promise<TaxRate[]> {
  return (await listRates({ page: 1, status: 'ACTIVE', limit: 100 }, signal)).items;
}

export async function createRate(body: {
  name: string;
  ratePercent: string;
  status: TaxStatus;
}): Promise<TaxRate> {
  return (await api.post<TaxRate>('/admin/tax/rates', body)).data;
}

export async function updateRate(
  id: string,
  body: { name?: string; ratePercent?: string; status?: TaxStatus },
): Promise<TaxRate> {
  return (await api.patch<TaxRate>(`/admin/tax/rates/${id}`, body)).data;
}

export async function deleteRate(id: string): Promise<Deleted> {
  return (await api.delete<Deleted>(`/admin/tax/rates/${id}`)).data;
}

// HSN codes -------------------------------------------------------------------------------------

export async function listHsnCodes(
  query: { page: number; q?: string; limit?: number },
  signal?: AbortSignal,
) {
  const result = await api.get<HsnCode[], PageMeta>('/admin/tax/hsn-codes', {
    params: { limit: LIMIT, ...query },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

export type HsnBody = {
  hsnCode?: string;
  description?: string | null;
  defaultTaxRateId?: string | null;
};

export async function createHsnCode(body: HsnBody & { hsnCode: string }): Promise<HsnCode> {
  return (await api.post<HsnCode>('/admin/tax/hsn-codes', body)).data;
}

export async function updateHsnCode(id: string, body: HsnBody): Promise<HsnCode> {
  return (await api.patch<HsnCode>(`/admin/tax/hsn-codes/${id}`, body)).data;
}

export async function deleteHsnCode(id: string): Promise<Deleted> {
  return (await api.delete<Deleted>(`/admin/tax/hsn-codes/${id}`)).data;
}

// Assignments -----------------------------------------------------------------------------------

export type AssignmentQuery = {
  page: number;
  targetType?: TargetType;
  targetId?: string;
  taxRateId?: string;
  activeOn?: string;
};

export async function listAssignments(query: AssignmentQuery, signal?: AbortSignal) {
  const result = await api.get<TaxAssignment[], PageMeta>('/admin/tax/assignments', {
    params: { limit: LIMIT, ...query },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

export async function createAssignment(body: {
  targetType: TargetType;
  targetId: string;
  hsnCodeId: string;
  taxRateId: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
}): Promise<TaxAssignment> {
  return (await api.post<TaxAssignment>('/admin/tax/assignments', body)).data;
}

/** Once an assignment has started only `effectiveTo` may change (409 `ASSIGNMENT_STARTED`). */
export async function updateAssignment(
  id: string,
  body: {
    hsnCodeId?: string;
    taxRateId?: string;
    effectiveFrom?: string;
    effectiveTo?: string | null;
  },
): Promise<TaxAssignment> {
  return (await api.patch<TaxAssignment>(`/admin/tax/assignments/${id}`, body)).data;
}

export async function deleteAssignment(id: string): Promise<Deleted> {
  return (await api.delete<Deleted>(`/admin/tax/assignments/${id}`)).data;
}

/** Products or categories to pick an assignment target from (their own list endpoints). */
export async function searchTargets(
  type: TargetType,
  q: string,
  signal?: AbortSignal,
): Promise<{ id: string; name: string }[]> {
  const path = type === 'PRODUCT' ? '/admin/products' : '/admin/categories';
  const result = await api.get<{ id: string; name: string }[]>(path, {
    params: { page: 1, limit: 20, ...(q !== '' ? { q } : {}) },
    signal,
  });
  return result.data.map((row) => ({ id: row.id, name: row.name }));
}

// Settings and preview --------------------------------------------------------------------------

export async function getTaxSettings(signal?: AbortSignal): Promise<TaxSettings> {
  return (await api.get<TaxSettings>('/admin/tax/settings', { signal })).data;
}

export type TaxSettingsBody = Partial<{
  sellerGstin: string | null;
  sellerStateCode: string | null;
  sellerLegalName: string | null;
  sellerAddress: SellerAddress | null;
  pricesIncludeTax: boolean;
  shippingTaxTreatment: ShippingTreatment;
  shippingFixedTaxRateId: string | null;
  invoiceRoundOff: boolean;
  invoiceTrigger: InvoiceTrigger;
  invoicePrefix: string;
  creditNotePrefix: string;
}>;

/** Answers the merged settings. */
export async function updateTaxSettings(body: TaxSettingsBody): Promise<TaxSettings> {
  return (await api.patch<TaxSettings>('/admin/tax/settings', body)).data;
}

export type PreviewBody = {
  /** Each line names a variant, or an HSN code with a rate. */
  lines: (
    | { variantId: string; netLineValue: string }
    | { hsnCode: string; ratePercent: string; netLineValue: string }
  )[];
  shippingCharge?: string;
  destinationStateCode: string;
  at?: string;
};

/** Works the tax out with the saved settings; writes nothing. */
export async function previewTax(body: PreviewBody): Promise<TaxPreview> {
  return (await api.post<TaxPreview>('/admin/tax/preview', body)).data;
}
