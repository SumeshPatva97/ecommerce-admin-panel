/**
 * Audit-log viewer (ecommerce-api audit.routes.ts, audit.mapper.ts; API_DOCUMENTATION.md §4.16).
 * Read and export only — nobody can change or delete an audit entry. There is no endpoint for a
 * single entry, so the viewer opens an entry from the list it already has.
 */
import { api, apiDownload } from '@/lib/apiClient';
import type { PageMeta } from '@/types/api';

export const AUDIT_ACTIONS = [
  'CREATE',
  'UPDATE',
  'DELETE',
  'RESTORE',
  'LOGIN',
  'LOGOUT',
  'LOGIN_FAILED',
  'PERMISSION_CHANGE',
  'ROLE_ASSIGN',
  'ROLE_REVOKE',
  'PERMISSION_DENIED',
  'EXPORT',
  'PRINT',
  'STATUS_CHANGE',
  'PASSWORD_RESET',
  'TOKEN_REUSE_DETECTED',
  'SETTINGS_CHANGE',
  'REFUND_APPROVE',
  'STOCK_ADJUST',
] as const;

export type AuditEntry = {
  id: string;
  createdAt: string;
  timezone: string;
  actor: {
    type: string;
    id: string | null;
    name: string | null;
    accountType: string | null;
    roles: string[];
    isSuperadmin: boolean;
  };
  action: string;
  eventKey: string | null;
  module: string;
  entityType: string;
  entityId: string | null;
  entityLabel: string | null;
  outcome: 'SUCCESS' | 'FAILURE';
  changes: { old: Record<string, unknown> | null; new: Record<string, unknown> | null } | null;
  changedFields: string[];
  metadata: Record<string, unknown> | null;
  reason: string | null;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
};

/** The filters the viewer offers; each is also a URL search parameter of `/audit-logs`. */
export type AuditFilters = {
  from?: string;
  to?: string;
  actorEmail?: string;
  action?: string;
  module?: string;
  entityType?: string;
  entityId?: string;
  outcome?: 'SUCCESS' | 'FAILURE';
};

export const AUDIT_FILTER_KEYS = [
  'from',
  'to',
  'actorEmail',
  'action',
  'module',
  'entityType',
  'entityId',
  'outcome',
] as const satisfies readonly (keyof AuditFilters)[];

export async function listAuditLogs(
  filters: AuditFilters & { page: number },
  signal?: AbortSignal,
) {
  const result = await api.get<AuditEntry[], PageMeta>('/admin/audit-logs', {
    params: { ...filters, limit: 25 },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

/** CSV of the entries matching the filters (re-authentication; at most 10 000 rows). */
export async function exportAuditCsv(filters: AuditFilters): Promise<Blob> {
  return apiDownload('/admin/audit-logs/export', {
    method: 'POST',
    body: { ...filters, format: 'csv' },
  });
}
