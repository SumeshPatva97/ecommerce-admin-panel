import { Navigate } from 'react-router';

import { firstPermitted } from '@/app/navigation';
import { can } from '@/lib/permissions';
import { useSessionStore } from '@/stores/sessionStore';

import { PageLoading } from './PageLoading';
import { DashboardHome } from './reports/DashboardHome';

/**
 * `/`. Staff without `dashboard.view` land on the first module they may open
 * (FRONTEND_STRUCTURE.md §8.1), or on their profile when there is none yet.
 */
export function StartPage() {
  const permissions = useSessionStore((state) => state.permissions);
  const isSuperadmin = useSessionStore((state) => state.user?.isSuperadmin === true);
  if (permissions === null && !isSuperadmin) return <PageLoading compact />;
  const check = (perm: string) => can(permissions, isSuperadmin, perm);
  if (check('dashboard.view')) return <DashboardHome />;
  const first = firstPermitted(check);
  return <Navigate to={first !== null && first !== '/' ? first : '/profile'} replace />;
}
