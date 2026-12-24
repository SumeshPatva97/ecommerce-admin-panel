import { LogOut, Menu, UserRound, X } from 'lucide-react';
import { useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router';

import { itemTarget, NAV } from '@/app/navigation';
import { signOut } from '@/features/auth';
import { cn } from '@/lib/cn';
import { can } from '@/lib/permissions';
import { useSessionStore } from '@/stores/sessionStore';

/**
 * Sidebar + top bar + page (ADMIN_PANEL_LAYOUT.md). Menu items are shown only with their
 * permission. Phones get the sidebar as a drawer; only the dashboard and orders are tuned for
 * phones (D-27), the other modules say so themselves.
 */
export function AdminShell() {
  const [open, setOpen] = useState(false);
  const user = useSessionStore((state) => state.user);
  const permissions = useSessionStore((state) => state.permissions);
  const isSuperadmin = user?.isSuperadmin === true;
  const { pathname } = useLocation();
  const check = (perm: string) => can(permissions, isSuperadmin, perm);
  const groups = NAV.map((group) => ({
    ...group,
    items: group.items.flatMap((item) => {
      const target = itemTarget(item, check);
      if (target === null) return [];
      // An item stays marked on every page behind it (its tabs and their detail pages).
      const pages = [item.to, ...(item.alt ?? []).map((page) => page.to)];
      const active = pages.some((page) =>
        page === '/' ? pathname === '/' : pathname === page || pathname.startsWith(`${page}/`),
      );
      return [{ label: item.label, target, active }];
    }),
  })).filter((group) => group.items.length > 0);

  const sidebar = (
    <nav aria-label="Admin" className="space-y-6 p-4">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="px-3 pb-1 text-xs font-medium uppercase tracking-label text-ink-600">
            {group.label}
          </p>
          <ul className="space-y-0.5">
            {group.items.map((item) => (
              <li key={item.label}>
                <Link
                  to={item.target}
                  aria-current={item.active ? 'page' : undefined}
                  onClick={() => setOpen(false)}
                  className={cn(
                    'block rounded-sm px-3 py-2 text-sm no-underline',
                    item.active
                      ? 'bg-wine-50 font-semibold text-wine-800'
                      : 'text-ink-900 hover:bg-wine-50',
                  )}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-ivory-50 lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-white focus:p-2"
      >
        Skip to content
      </a>
      <aside className="hidden border-r border-line-200 bg-white lg:block">
        <div className="border-b border-line-200 px-7 py-5 font-display text-xl text-wine-800">
          Admin
        </div>
        {sidebar}
      </aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-ink-900/40"
            onClick={() => setOpen(false)}
          />
          <aside className="relative h-full w-72 max-w-[85vw] overflow-y-auto bg-white">
            <div className="flex items-center justify-between border-b border-line-200 px-4 py-3">
              <span className="font-display text-xl text-wine-800">Admin</span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setOpen(false)}
                className="inline-flex h-11 w-11 items-center justify-center"
              >
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="min-w-0">
        <header className="flex items-center justify-between gap-3 border-b border-line-200 bg-white px-4 py-2 lg:px-8">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setOpen(true)}
            className="inline-flex h-11 w-11 items-center justify-center lg:hidden"
          >
            <Menu aria-hidden="true" className="h-5 w-5" />
          </button>
          <span className="flex-1" />
          <Link
            to="/profile"
            className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-900 no-underline"
          >
            <UserRound aria-hidden="true" className="h-4 w-4" />
            {user?.firstName ?? 'Profile'}
            {isSuperadmin && (
              <span className="rounded-full bg-wine-50 px-2 py-0.5 text-xs text-wine-800">
                Superadmin
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex min-h-11 items-center gap-2 px-2 text-sm text-ink-900"
          >
            <LogOut aria-hidden="true" className="h-4 w-4" />
            Sign out
          </button>
        </header>
        <main id="main" tabIndex={-1} className="px-4 py-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
