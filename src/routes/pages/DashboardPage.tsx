import { Navigate } from 'react-router';

import { firstPermitted } from '@/app/navigation';
import { PageTitle } from '@/components/ui/PageTitle';
import { can } from '@/lib/permissions';
import { useSessionStore } from '@/stores/sessionStore';

import { PageLoading } from './PageLoading';

/**
 * `/`. Staff without `dashboard.view` land on the first module they may open
 * (FRONTEND_STRUCTURE.md §8.1), or on their profile when there is none yet.
 */
export function StartPage() {
  const permissions = useSessionStore((state) => state.permissions);
  const isSuperadmin = useSessionStore((state) => state.user?.isSuperadmin === true);
  if (permissions === null && !isSuperadmin) return <PageLoading compact />;
  const check = (perm: string) => can(permissions, isSuperadmin, perm);
  if (check('dashboard.view')) return <DashboardPage />;
  const first = firstPermitted(check);
  return <Navigate to={first !== null && first !== '/' ? first : '/profile'} replace />;
}

/** The widgets and reports come with milestone AD-8; until then the start page says so. */
function DashboardPage() {
  const firstName = useSessionStore((state) => state.user?.firstName ?? '');
  return (
    <>
      <PageTitle title="Dashboard" />
      <h1 className="text-3xl">Welcome, {firstName}</h1>
      <p className="mt-3 max-w-2xl text-sm text-ink-600">
        The admin panel is being built module by module. Sales figures and reports will appear here
        once they are added; the menu shows each module as it becomes available.
      </p>
    </>
  );
}
