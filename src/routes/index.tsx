import type { RouteObject } from 'react-router';

import { RequireGuest, RequirePermission, RequireStaffAuth } from './guards';
import { NotFoundPage } from './pages/ErrorPages';
import { PageLoading } from './pages/PageLoading';

/**
 * Admin routes (FRONTEND_STRUCTURE.md §8.1). Pages are lazy route modules. Module routes are added
 * with their milestone, each inside `RequirePermission` with the key of its sidebar item.
 */
/** Pages that need `perm`: without it the shell shows "You do not have access". */
function guarded(perm: string, children: RouteObject[]): RouteObject {
  return { element: <RequirePermission perm={perm} />, children };
}

export const routes: RouteObject[] = [
  {
    HydrateFallback: () => <PageLoading />,
    children: [
      {
        Component: RequireGuest,
        children: [
          {
            path: 'login',
            lazy: async () => ({ Component: (await import('./pages/AuthPages')).LoginPage }),
          },
          {
            path: 'forgot-password',
            lazy: async () => ({
              Component: (await import('./pages/AuthPages')).ForgotPasswordPage,
            }),
          },
          // Accepting an invitation signs in; the guard then takes the new staff member inside.
          {
            path: 'accept-invite',
            lazy: async () => {
              const { NewPasswordPage } = await import('./pages/AuthPages');
              return { Component: () => <NewPasswordPage purpose="invite" /> };
            },
          },
        ],
      },
      {
        path: 'reset-password',
        lazy: async () => {
          const { NewPasswordPage } = await import('./pages/AuthPages');
          return { Component: () => <NewPasswordPage purpose="reset" /> };
        },
      },
      {
        Component: RequireStaffAuth,
        children: [
          {
            lazy: async () => ({
              Component: (await import('./layouts/AdminShell')).AdminShell,
            }),
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import('./pages/DashboardPage')).StartPage,
                }),
              },
              {
                path: 'profile',
                lazy: async () => ({
                  Component: (await import('./pages/ProfilePage')).ProfilePage,
                }),
              },
              // Administration (AD-1). Each page sits behind the key of its menu item.
              guarded('admin_users.view', [
                {
                  path: 'admin-users',
                  lazy: async () => ({
                    Component: (await import('./pages/staff/StaffListPage')).StaffListPage,
                  }),
                },
                {
                  path: 'admin-users/:userId',
                  lazy: async () => ({
                    Component: (await import('./pages/staff/StaffDetailPage')).StaffDetailPage,
                  }),
                },
              ]),
              guarded('admin_users.create', [
                {
                  // react-router ranks this static path above `admin-users/:userId`.
                  path: 'admin-users/new',
                  lazy: async () => ({
                    Component: (await import('./pages/staff/InviteStaffPage')).InviteStaffPage,
                  }),
                },
              ]),
              guarded('roles.view', [
                {
                  path: 'roles',
                  lazy: async () => ({
                    Component: (await import('./pages/staff/RolesPages')).RolesListPage,
                  }),
                },
                {
                  path: 'roles/:roleId',
                  lazy: async () => ({
                    Component: (await import('./pages/staff/RolesPages')).RoleEditPage,
                  }),
                },
              ]),
              guarded('roles.create', [
                {
                  path: 'roles/new',
                  lazy: async () => ({
                    Component: (await import('./pages/staff/RolesPages')).RoleEditPage,
                  }),
                },
              ]),
              guarded('audit_logs.view', [
                {
                  path: 'audit-logs',
                  lazy: async () => ({
                    Component: (await import('./pages/AuditLogsPage')).AuditLogsPage,
                  }),
                },
              ]),
              { path: '*', Component: NotFoundPage },
            ],
          },
        ],
      },
    ],
  },
];
