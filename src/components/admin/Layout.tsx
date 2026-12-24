import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';

import { PageTitle } from '@/components/ui/PageTitle';
import { cn } from '@/lib/cn';

/** Header of an admin screen (ADMIN_SITEMAP.md §4): back link, title, status, actions. */
export function PageHeader({
  title,
  back,
  status,
  actions,
  children,
}: {
  title: string;
  back?: { to: string; label: string };
  status?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-6">
      <PageTitle title={title} />
      {back !== undefined && (
        <Link
          to={back.to}
          className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-wine-700 no-underline"
        >
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1 className="break-words text-3xl">{title}</h1>
          {status}
        </div>
        {actions !== undefined && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </header>
  );
}

export function Card({
  title,
  actions,
  children,
  className,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={cn('border border-line-200 bg-white p-5 md:p-6', className)}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** Tabs that are pages (Staff · Roles): real links, shown only when allowed. */
export function PageTabs({ tabs }: { tabs: { to: string; label: string; show: boolean }[] }) {
  const visible = tabs.filter((tab) => tab.show);
  if (visible.length < 2) return null;
  return (
    <nav aria-label="Sections" className="mb-6 flex gap-1 border-b border-line-200">
      {visible.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          className={({ isActive }) =>
            cn(
              '-mb-px inline-flex min-h-11 items-center border-b-2 px-4 text-sm no-underline',
              isActive
                ? 'border-wine-700 font-semibold text-wine-800'
                : 'border-transparent text-ink-600 hover:text-ink-900',
            )
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}

/**
 * Admin tables scroll sideways inside themselves, never the page. Every table has links or
 * controls in its rows, so keyboard focus moving into a row scrolls it into view.
 */
export function TableWrap({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div
      className="overflow-x-auto border border-line-200 bg-white"
      role="region"
      aria-label={label}
    >
      <table aria-label={label} className="w-full min-w-[640px] text-left text-sm">
        {children}
      </table>
    </div>
  );
}

export const th = 'border-b border-line-200 px-4 py-3 font-medium text-ink-600';
export const td = 'border-b border-line-200 px-4 py-3 align-top';
