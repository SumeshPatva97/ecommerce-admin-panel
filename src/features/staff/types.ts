/**
 * Staff, roles and the permission catalogue — shapes of ecommerce-api `modules/staff`
 * (staff.mapper.ts, staff.service.ts, roles.service.ts). API_DOCUMENTATION.md §4.15.
 */
import { z } from 'zod';

export const STAFF_STATUSES = ['PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'DISABLED'] as const;
export type StaffStatus = (typeof STAFF_STATUSES)[number];

export const STATUS_LABELS: Record<StaffStatus, string> = {
  PENDING_VERIFICATION: 'Invited',
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  DISABLED: 'Disabled',
};

export type RoleSummary = {
  id: string;
  code: string;
  name: string;
  isSystem: boolean;
  isActive: boolean;
};

export type Staff = {
  id: string;
  email: string;
  firstName: string;
  lastName: string | null;
  phone: string | null;
  status: StaffStatus;
  isSuperadmin: boolean;
  mfaEnabled: boolean;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  roles: RoleSummary[];
};

export type StaffDetail = Staff & {
  /** `ALL` for a Superadmin. */
  permissions: 'ALL' | string[];
  deniedOverrides: { permissionKey: string; reason: string | null; createdAt: string }[];
};

export type RoleListItem = RoleSummary & {
  description: string | null;
  userCount: number;
  permissionCount: number;
  createdAt: string;
  updatedAt: string;
};

export type Role = RoleSummary & {
  description: string | null;
  permissionKeys: string[];
  userCount: number;
  createdAt: string;
  updatedAt: string;
};

export type PermissionGroup = {
  module: string;
  label: string;
  actions: {
    key: string;
    action: string;
    label: string;
    description: string;
    isCritical: boolean;
    isReserved: boolean;
  }[];
};

export const fullName = (person: { firstName: string; lastName: string | null }): string =>
  [person.firstName, person.lastName].filter(Boolean).join(' ');

// Forms ----------------------------------------------------------------------------------------

const name = z.string().trim().min(1, 'Enter a name.').max(80, 'At most 80 characters.');
const optionalText = (max: number) => z.string().trim().max(max, `At most ${max} characters.`);

export const inviteSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Enter an email address.')
    .pipe(z.email('Enter a valid email address.')),
  firstName: name,
  lastName: optionalText(80),
  phone: optionalText(20),
  roleIds: z.array(z.string()),
  isSuperadmin: z.boolean(),
});
export type InviteValues = z.infer<typeof inviteSchema>;

export const profileSchema = z.object({
  firstName: name,
  lastName: optionalText(80),
  phone: optionalText(20),
});
export type ProfileValues = z.infer<typeof profileSchema>;

export const reasonSchema = z.object({
  reason: z.string().trim().min(1, 'Give a reason; it is kept in the audit log.').max(500),
});
export type ReasonValues = z.infer<typeof reasonSchema>;

export const roleSchema = z.object({
  code: z.string(),
  name: z.string().trim().min(2, 'At least 2 characters.').max(50, 'At most 50 characters.'),
  description: optionalText(500),
  isActive: z.boolean(),
  comment: optionalText(500),
});
export type RoleValues = z.infer<typeof roleSchema>;

export const ROLE_CODE = /^[A-Z_]{2,30}$/;
