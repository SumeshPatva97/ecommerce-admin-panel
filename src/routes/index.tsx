import type { RouteObject } from 'react-router';

import { RequireGuest, RequireStaffAuth } from './guards';
import { NotFoundPage } from './pages/ErrorPages';
import { PageLoading } from './pages/PageLoading';

/**
 * Admin routes (FRONTEND_STRUCTURE.md §8.1). Pages are lazy route modules. Module routes are added
 * with their milestone, each inside `RequirePermission` with the key of its sidebar item.
 */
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
              { path: '*', Component: NotFoundPage },
            ],
          },
        ],
      },
    ],
  },
];
