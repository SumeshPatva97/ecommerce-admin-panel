/**
 * `/admin/orders` (ecommerce-api orders.routes.ts `createOrdersAdminRouter`). None of these
 * routes asks for re-authentication today; the screens still run every change through
 * `withReauth`, so a later `REAUTH_REQUIRED` from the API is handled without a code change.
 */
import { api, apiDownload } from '@/lib/apiClient';
import type { PageMeta } from '@/types/api';

import type {
  AdminOrder,
  ApproveBody,
  CancelBody,
  CancelResult,
  InvoiceType,
  OrderListItem,
  OrderListQuery,
  OrderNote,
  StatusChangeBody,
} from './types';
import { ORDER_PAGE_SIZE } from './types';

export async function listOrders(query: OrderListQuery, signal?: AbortSignal) {
  const result = await api.get<OrderListItem[], PageMeta>('/admin/orders', {
    params: { ...query, limit: ORDER_PAGE_SIZE },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

export async function getOrder(orderId: string, signal?: AbortSignal): Promise<AdminOrder> {
  return (await api.get<AdminOrder>(`/admin/orders/${orderId}`, { signal })).data;
}

/** Only canonical transitions; the answer is the whole order. */
export async function changeOrderStatus(
  orderId: string,
  body: StatusChangeBody,
): Promise<AdminOrder> {
  return (await api.post<AdminOrder>(`/admin/orders/${orderId}/status`, body)).data;
}

/** Staff cancellation before SHIPPED; needs `orders.update` and `orders.approve`. */
export async function cancelOrder(orderId: string, body: CancelBody): Promise<CancelResult> {
  return (await api.post<CancelResult>(`/admin/orders/${orderId}/cancel`, body)).data;
}

export async function approveCancellation(
  orderId: string,
  body: ApproveBody,
): Promise<CancelResult> {
  return (await api.post<CancelResult>(`/admin/orders/${orderId}/cancellation/approve`, body)).data;
}

/** The order goes back to Processing; the reason is sent to the customer. */
export async function rejectCancellation(orderId: string, reason: string): Promise<AdminOrder> {
  return (await api.post<AdminOrder>(`/admin/orders/${orderId}/cancellation/reject`, { reason }))
    .data;
}

/** Internal note (staff only). */
export async function addOrderNote(orderId: string, note: string): Promise<OrderNote> {
  return (
    await api.post<OrderNote>(`/admin/orders/${orderId}/notes`, { note, visibility: 'INTERNAL' })
  ).data;
}

/** The PDF of a tax invoice or credit note; the API records the print in the audit log. */
export async function downloadOrderDocument(
  orderId: string,
  type: InvoiceType,
  invoiceNumber: string,
): Promise<Blob> {
  const query = new URLSearchParams({ type, invoiceNumber });
  return apiDownload(`/admin/orders/${orderId}/invoice?${query.toString()}`);
}

/** The file name the API gives the PDF (invoices.pdf.ts `pdfFilename`). */
export const documentFilename = (invoiceNumber: string): string =>
  `${invoiceNumber.replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`;
