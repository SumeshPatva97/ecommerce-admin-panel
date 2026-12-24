/**
 * `/admin/users`, `/admin/roles`, `/admin/permissions` (ecommerce-api staff.routes.ts). Every
 * change is a critical operation: the API may answer 403 `REAUTH_REQUIRED`, so callers wrap
 * these in `withReauth` (features/auth).
 */
import { api } from '@/lib/apiClient';
import type { PageMeta } from '@/types/api';

import type { PermissionGroup, Role, RoleListItem, Staff, StaffDetail, StaffStatus } from './types';

export type StaffQuery = {
  page: number;
  q?: string;
  status?: StaffStatus;
  roleId?: string;
};

export async function listStaff(query: StaffQuery, signal?: AbortSignal) {
  const result = await api.get<Staff[], PageMeta>('/admin/users', {
    params: { ...query, limit: 25 },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

export async function getStaff(userId: string, signal?: AbortSignal): Promise<StaffDetail> {
  return (await api.get<StaffDetail>(`/admin/users/${userId}`, { signal })).data;
}

export type InviteBody = {
  email: string;
  firstName: string;
  lastName?: string;
  phone?: string;
  roleIds: string[];
  isSuperadmin?: boolean;
};

/** Creates the account as invited and emails the invitation (72 h). */
export async function inviteStaff(body: InviteBody): Promise<Staff> {
  return (await api.post<Staff>('/admin/users', body)).data;
}

export async function updateStaff(
  userId: string,
  body: { firstName?: string; lastName?: string | null; phone?: string | null },
): Promise<Staff> {
  return (await api.patch<Staff>(`/admin/users/${userId}`, body)).data;
}

/** Replaces the roles; the API signs the staff member out everywhere when they change. */
export async function setStaffRoles(userId: string, roleIds: string[]) {
  return (
    await api.put<Staff & { sessionsRevoked: number }>(`/admin/users/${userId}/roles`, { roleIds })
  ).data;
}

export async function setDenyOverrides(
  userId: string,
  overrides: { permissionKey: string; reason?: string }[],
) {
  return (
    await api.put<{ sessionsRevoked: number }>(`/admin/users/${userId}/permission-overrides`, {
      overrides: overrides.map((o) => ({ ...o, effect: 'DENY' as const })),
    })
  ).data;
}

export async function setStaffStatus(
  userId: string,
  status: Exclude<StaffStatus, 'PENDING_VERIFICATION'>,
  reason: string,
) {
  return (
    await api.patch<Staff & { sessionsRevoked: number }>(`/admin/users/${userId}/status`, {
      status,
      reason,
    })
  ).data;
}

export async function revokeStaffSessions(userId: string) {
  return (
    await api.delete<{ userId: string; sessionsRevoked: number }>(`/admin/users/${userId}/sessions`)
  ).data;
}

export async function deleteStaff(userId: string): Promise<void> {
  await api.delete(`/admin/users/${userId}`);
}

// Roles -----------------------------------------------------------------------------------------

export async function listRoles(
  query: { page: number; q?: string; isActive?: 'true' | 'false'; limit?: number },
  signal?: AbortSignal,
) {
  const result = await api.get<RoleListItem[], PageMeta>('/admin/roles', {
    params: { limit: 25, ...query },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

export async function getRole(roleId: string, signal?: AbortSignal): Promise<Role> {
  return (await api.get<Role>(`/admin/roles/${roleId}`, { signal })).data;
}

export async function createRole(body: {
  code: string;
  name: string;
  description?: string;
  permissionKeys: string[];
}): Promise<Role> {
  return (await api.post<Role>('/admin/roles', body)).data;
}

export async function updateRole(
  roleId: string,
  body: { name?: string; description?: string | null; isActive?: boolean },
): Promise<Role> {
  return (await api.patch<Role>(`/admin/roles/${roleId}`, body)).data;
}

export async function setRolePermissions(
  roleId: string,
  permissionKeys: string[],
  comment?: string,
) {
  return (
    await api.put<{
      roleId: string;
      permissionKeys: string[];
      diff: { added: string[]; removed: string[] };
      affectedUsers: number;
    }>(`/admin/roles/${roleId}/permissions`, {
      permissionKeys,
      ...(comment === undefined || comment === '' ? {} : { comment }),
    })
  ).data;
}

export async function deleteRole(roleId: string): Promise<void> {
  await api.delete(`/admin/roles/${roleId}`);
}

export async function getPermissionCatalogue(signal?: AbortSignal): Promise<PermissionGroup[]> {
  return (await api.get<PermissionGroup[]>('/admin/permissions', { signal })).data;
}
