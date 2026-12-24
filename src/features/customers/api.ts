/**
 * `/admin/customers` (ecommerce-api customers.routes.ts). `customers.update` is not a critical
 * key, so the status change asks for no re-authentication today; the screen still runs it
 * through `withReauth`, so a later `REAUTH_REQUIRED` is handled without a code change.
 */
import { api } from '@/lib/apiClient';
import type { PageMeta } from '@/types/api';

import type {
  CustomerDetail,
  CustomerListItem,
  CustomerListQuery,
  SetStatusBody,
  SetStatusResult,
} from './types';
import { CUSTOMER_PAGE_SIZE } from './types';

export async function listCustomers(query: CustomerListQuery, signal?: AbortSignal) {
  const result = await api.get<CustomerListItem[], PageMeta>('/admin/customers', {
    params: { ...query, limit: CUSTOMER_PAGE_SIZE },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

export async function getCustomer(customerId: string, signal?: AbortSignal) {
  return (await api.get<CustomerDetail>(`/admin/customers/${customerId}`, { signal })).data;
}

/** Needs a reason; every session of the customer ends and the change is audited. */
export async function setCustomerStatus(
  customerId: string,
  body: SetStatusBody,
): Promise<SetStatusResult> {
  return (await api.patch<SetStatusResult>(`/admin/customers/${customerId}/status`, body)).data;
}
