import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router';

import { can } from '@/lib/permissions';
import { loginUrl, safeReturnTo } from '@/lib/returnTo';
import { useSessionStore } from '@/stores/sessionStore';

import { ForbiddenContent } from './pages/ErrorPages';
import { PageLoading } from './pages/PageLoading';

/**
 * Route guards (FRONTEND_STRUCTURE.md §8.1). They decide what to show; the API authorises every
 * request on its own.
 */

/** Everything except the sign-in pages. */
export function RequireStaffAuth() {
  const status = useSessionStore((state) => state.status);
  const location = useLocation();
  if (status === 'unknown') return <PageLoading />;
  if (status === 'anonymous') {
    return <Navigate to={loginUrl(`${location.pathname}${location.search}`)} replace />;
  }
  return <Outlet />;
}

/** Sign-in pages. A signed-in staff member goes on to `returnTo`, or to the start page. */
export function RequireGuest() {
  const status = useSessionStore((state) => state.status);
  const [searchParams] = useSearchParams();
  if (status === 'unknown') return <PageLoading />;
  if (status === 'authenticated') {
    return <Navigate to={safeReturnTo(searchParams.get('returnTo'), '/')} replace />;
  }
  return <Outlet />;
}

/** A module page: the key is the same as the one on its sidebar item (`app/navigation.ts`). */
export function RequirePermission({ perm }: { perm: string }) {
  const allowed = useSessionStore((state) =>
    can(state.permissions, state.user?.isSuperadmin === true, perm),
  );
  const loaded = useSessionStore(
    (state) => state.permissions !== null || state.user?.isSuperadmin === true,
  );
  if (!loaded) return <PageLoading compact />;
  if (!allowed) return <ForbiddenContent />;
  return <Outlet />;
}
