/**
 * A small in-memory API for staff, roles, the permission catalogue and audit logs. Shapes follow
 * ecommerce-api `modules/staff` and `modules/audit`. `requireReauthOnce()` makes the next change
 * answer 403 `REAUTH_REQUIRED` until `POST /admin/auth/reauth` succeeds with "right one".
 */
import type { AuditEntry } from '@/features/audit';
import type { PermissionGroup, Role, Staff } from '@/features/staff';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';
import { STAFF_ID } from './session';

const at = '2026-12-20T10:00:00.000Z';

export const catalogue: PermissionGroup[] = [
  {
    module: 'admin_users',
    label: 'Admin Users',
    actions: [
      {
        key: 'admin_users.view',
        action: 'view',
        label: 'View',
        description: 'View staff',
        isCritical: false,
        isReserved: false,
      },
      {
        key: 'admin_users.create',
        action: 'create',
        label: 'Create',
        description: 'Invite staff',
        isCritical: true,
        isReserved: false,
      },
      {
        key: 'admin_users.update',
        action: 'update',
        label: 'Update',
        description: 'Edit staff',
        isCritical: true,
        isReserved: false,
      },
    ],
  },
  {
    module: 'products',
    label: 'Products',
    actions: [
      {
        key: 'products.view',
        action: 'view',
        label: 'View',
        description: 'View products',
        isCritical: false,
        isReserved: false,
      },
      {
        key: 'products.create',
        action: 'create',
        label: 'Create',
        description: 'Create products',
        isCritical: false,
        isReserved: false,
      },
      {
        key: 'products.export',
        action: 'export',
        label: 'Export',
        description: 'Export products',
        isCritical: true,
        isReserved: false,
      },
    ],
  },
];

const role = (id: string, code: string, name: string, keys: string[], isSystem = false): Role => ({
  id,
  code,
  name,
  description: null,
  isSystem,
  isActive: true,
  permissionKeys: keys,
  userCount: 1,
  createdAt: at,
  updatedAt: at,
});

export const ROLE_IDS = {
  superadmin: '11111111-0000-4000-8000-000000000001',
  admin: '11111111-0000-4000-8000-000000000002',
  catalog: '11111111-0000-4000-8000-000000000003',
  support: '11111111-0000-4000-8000-000000000004',
};

export const PRIYA_ID = '22222222-0000-4000-8000-000000000001';

function seedRoles(): Role[] {
  return [
    role(ROLE_IDS.superadmin, 'SUPERADMIN', 'Superadmin', [], true),
    role(ROLE_IDS.admin, 'ADMIN', 'Admin', ['admin_users.view', 'products.view'], true),
    role(
      ROLE_IDS.catalog,
      'CATALOG_MANAGER',
      'Catalog manager',
      ['products.view', 'products.create'],
      true,
    ),
    role(ROLE_IDS.support, 'SUPPORT', 'Support', ['products.view']),
  ];
}

function seedStaff(roles: Role[]): Staff[] {
  const summary = (r: Role) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    isSystem: r.isSystem,
    isActive: r.isActive,
  });
  return [
    {
      id: STAFF_ID,
      email: 'asha@example.com',
      firstName: 'Asha',
      lastName: 'Rao',
      phone: null,
      status: 'ACTIVE',
      isSuperadmin: true,
      mfaEnabled: true,
      emailVerified: true,
      lastLoginAt: at,
      createdAt: at,
      updatedAt: at,
      roles: [],
    },
    {
      id: PRIYA_ID,
      email: 'priya@example.com',
      firstName: 'Priya',
      lastName: 'Shah',
      phone: '+919876543210',
      status: 'ACTIVE',
      isSuperadmin: false,
      mfaEnabled: false,
      emailVerified: true,
      lastLoginAt: null,
      createdAt: at,
      updatedAt: at,
      roles: [summary(roles[2]!)],
    },
  ];
}

export const auditEntries: AuditEntry[] = [
  {
    id: 'a-1',
    createdAt: at,
    timezone: 'Asia/Kolkata',
    actor: {
      type: 'STAFF',
      id: STAFF_ID,
      name: 'Asha Rao',
      accountType: 'STAFF',
      roles: ['SUPERADMIN'],
      isSuperadmin: true,
    },
    action: 'STATUS_CHANGE',
    eventKey: 'admin_users.status_changed',
    module: 'admin_users',
    entityType: 'User',
    entityId: PRIYA_ID,
    entityLabel: 'Priya Shah',
    outcome: 'SUCCESS',
    changes: { old: { status: 'ACTIVE' }, new: { status: 'SUSPENDED' } },
    changedFields: ['status'],
    metadata: { sessionsRevoked: 1 },
    reason: 'Left the team',
    ip: '127.0.0.1',
    userAgent: 'Chrome on Windows',
    requestId: 'req-123',
  },
  {
    id: 'a-2',
    createdAt: at,
    timezone: 'Asia/Kolkata',
    actor: {
      type: 'SYSTEM',
      id: null,
      name: null,
      accountType: null,
      roles: [],
      isSuperadmin: false,
    },
    action: 'LOGIN_FAILED',
    eventKey: null,
    module: 'admin_auth',
    entityType: 'User',
    entityId: null,
    entityLabel: null,
    outcome: 'FAILURE',
    changes: null,
    changedFields: [],
    metadata: null,
    reason: null,
    ip: null,
    userAgent: null,
    requestId: null,
  },
];

let reauthNeeded = false;
export function requireReauthOnce(): void {
  reauthNeeded = true;
}

const reauthRequired = () =>
  HttpResponse.json(errorEnvelope('REAUTH_REQUIRED', 'Please confirm your password to continue.'), {
    status: 403,
  });

/** Registers the handlers with fresh data; returns the data so a test can look at it. */
export function staffAdminApi() {
  reauthNeeded = false;
  const roles = seedRoles();
  const staff = seedStaff(roles);
  const denied = new Map<
    string,
    { permissionKey: string; reason: string | null; createdAt: string }[]
  >();
  const summary = (r: Role) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    isSystem: r.isSystem,
    isActive: r.isActive,
  });
  const detail = (s: Staff) => ({
    ...s,
    permissions: s.isSuperadmin
      ? 'ALL'
      : [
          ...new Set(
            s.roles.flatMap((r) => roles.find((x) => x.id === r.id)?.permissionKeys ?? []),
          ),
        ].sort(),
    deniedOverrides: denied.get(s.id) ?? [],
  });
  /** Runs a change, unless a re-authentication is due. */
  const change = async (request: Request, run: (body: Record<string, unknown>) => Response) => {
    const body = ((await record(request)) ?? {}) as Record<string, unknown>;
    if (reauthNeeded) return reauthRequired();
    return run(body);
  };
  const notFound = () =>
    HttpResponse.json(errorEnvelope('NOT_FOUND', 'Not found.'), { status: 404 });

  server.use(
    http.post(`${API}/admin/auth/reauth`, async ({ request }) => {
      const body = (await record(request)) as { password?: string };
      if (body.password !== 'right one') {
        return HttpResponse.json(errorEnvelope('INVALID_CREDENTIALS', 'Password is incorrect.'), {
          status: 401,
        });
      }
      reauthNeeded = false;
      return HttpResponse.json(envelope({ reauthenticated: true }));
    }),

    http.get(`${API}/admin/users`, ({ request }) => {
      const url = seen(request);
      const q = url.searchParams.get('q')?.toLowerCase();
      const status = url.searchParams.get('status');
      const roleId = url.searchParams.get('roleId');
      const items = staff.filter(
        (s) =>
          (q === undefined ||
            `${s.firstName} ${s.lastName} ${s.email}`.toLowerCase().includes(q)) &&
          (status === null || s.status === status) &&
          (roleId === null || s.roles.some((r) => r.id === roleId)),
      );
      return HttpResponse.json(envelope(items, pageMeta(1, 25, items.length)));
    }),
    http.post(`${API}/admin/users`, ({ request }) =>
      change(request, (body) => {
        const created: Staff = {
          id: '33333333-0000-4000-8000-000000000001',
          email: String(body.email),
          firstName: String(body.firstName),
          lastName: (body.lastName as string | undefined) ?? null,
          phone: null,
          status: 'PENDING_VERIFICATION',
          isSuperadmin: body.isSuperadmin === true,
          mfaEnabled: false,
          emailVerified: false,
          lastLoginAt: null,
          createdAt: at,
          updatedAt: at,
          roles: roles.filter((r) => (body.roleIds as string[]).includes(r.id)).map(summary),
        };
        staff.push(created);
        return HttpResponse.json(envelope(created), { status: 201 });
      }),
    ),
    http.get(`${API}/admin/users/:userId`, ({ request, params }) => {
      seen(request);
      const found = staff.find((s) => s.id === params.userId);
      return found === undefined ? notFound() : HttpResponse.json(envelope(detail(found)));
    }),
    http.put(`${API}/admin/users/:userId/roles`, ({ request, params }) =>
      change(request, (body) => {
        const found = staff.find((s) => s.id === params.userId)!;
        found.roles = roles.filter((r) => (body.roleIds as string[]).includes(r.id)).map(summary);
        return HttpResponse.json(envelope({ ...found, sessionsRevoked: 2 }));
      }),
    ),
    http.put(`${API}/admin/users/:userId/permission-overrides`, ({ request, params }) =>
      change(request, (body) => {
        const rows = body.overrides as { permissionKey: string; reason?: string }[];
        denied.set(
          String(params.userId),
          rows.map((r) => ({
            permissionKey: r.permissionKey,
            reason: r.reason ?? null,
            createdAt: at,
          })),
        );
        return HttpResponse.json(
          envelope({ userId: params.userId, overrides: rows, sessionsRevoked: 1 }),
        );
      }),
    ),
    http.patch(`${API}/admin/users/:userId/status`, ({ request, params }) =>
      change(request, (body) => {
        const found = staff.find((s) => s.id === params.userId)!;
        found.status = body.status as Staff['status'];
        return HttpResponse.json(envelope({ ...found, sessionsRevoked: 1 }));
      }),
    ),
    http.delete(`${API}/admin/users/:userId/sessions`, ({ request, params }) =>
      change(request, () =>
        HttpResponse.json(envelope({ userId: params.userId, sessionsRevoked: 3 })),
      ),
    ),

    http.get(`${API}/admin/roles`, ({ request }) => {
      const url = seen(request);
      const active = url.searchParams.get('isActive');
      const items = roles
        .filter((r) => active === null || String(r.isActive) === active)
        .map(({ permissionKeys, ...rest }) => ({
          ...rest,
          permissionCount: permissionKeys.length,
        }));
      return HttpResponse.json(envelope(items, pageMeta(1, 25, items.length)));
    }),
    http.get(`${API}/admin/roles/:roleId`, ({ request, params }) => {
      seen(request);
      const found = roles.find((r) => r.id === params.roleId);
      return found === undefined ? notFound() : HttpResponse.json(envelope(found));
    }),
    http.post(`${API}/admin/roles`, ({ request }) =>
      change(request, (body) => {
        const created = role(
          '44444444-0000-4000-8000-000000000001',
          String(body.code),
          String(body.name),
          body.permissionKeys as string[],
        );
        roles.push(created);
        return HttpResponse.json(envelope(created), { status: 201 });
      }),
    ),
    http.patch(`${API}/admin/roles/:roleId`, ({ request, params }) =>
      change(request, (body) => {
        const found = roles.find((r) => r.id === params.roleId)!;
        Object.assign(found, body);
        return HttpResponse.json(envelope(found));
      }),
    ),
    http.put(`${API}/admin/roles/:roleId/permissions`, ({ request, params }) =>
      change(request, (body) => {
        const found = roles.find((r) => r.id === params.roleId)!;
        const next = body.permissionKeys as string[];
        const diff = {
          added: next.filter((k) => !found.permissionKeys.includes(k)),
          removed: found.permissionKeys.filter((k) => !next.includes(k)),
        };
        found.permissionKeys = next;
        return HttpResponse.json(
          envelope({
            roleId: found.id,
            code: found.code,
            permissionKeys: next,
            diff,
            affectedUsers: 1,
          }),
        );
      }),
    ),
    http.get(`${API}/admin/permissions`, ({ request }) => {
      seen(request);
      return HttpResponse.json(envelope(catalogue));
    }),

    http.get(`${API}/admin/audit-logs`, ({ request }) => {
      const url = seen(request);
      const action = url.searchParams.get('action');
      const items = auditEntries.filter((e) => action === null || e.action === action);
      return HttpResponse.json(envelope(items, pageMeta(1, 25, items.length)));
    }),
    http.post(`${API}/admin/audit-logs/export`, ({ request }) =>
      change(
        request,
        () =>
          new HttpResponse('Audit log export\r\n', {
            headers: { 'Content-Type': 'text/csv; charset=utf-8' },
          }),
      ),
    ),
  );
  return { staff, roles, denied };
}
