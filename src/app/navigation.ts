/**
 * The sidebar — single source for the menu and the route guards (FRONTEND_STRUCTURE.md §8.2,
 * ADMIN_SITEMAP.md §2, Phase 2 grouping R-30). An item lists the permission its route needs;
 * the same key guards the route, so hiding an item and blocking its page cannot diverge.
 *
 * Only modules that are built are listed; each milestone (AD-2 … AD-8) adds its own entries.
 */
export type NavPage = { to: string; perm: string };
/**
 * `to` / `perm` is the page the item opens. `alt` lists other pages behind the same item (its
 * tabs): the item shows when any of them is allowed and opens the first allowed one.
 */
export type NavItem = NavPage & { label: string; alt?: NavPage[] };
export type NavGroup = { label: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ label: 'Dashboard', to: '/', perm: 'dashboard.view' }],
  },
  {
    label: 'Administration',
    items: [
      {
        label: 'Staff & roles',
        to: '/admin-users',
        perm: 'admin_users.view',
        alt: [{ to: '/roles', perm: 'roles.view' }],
      },
      { label: 'Audit logs', to: '/audit-logs', perm: 'audit_logs.view' },
    ],
  },
];

/** Where the item leads for this staff member, or null when none of its pages is allowed. */
export function itemTarget(item: NavItem, check: (perm: string) => boolean): string | null {
  for (const page of [{ to: item.to, perm: item.perm }, ...(item.alt ?? [])]) {
    if (check(page.perm)) return page.to;
  }
  return null;
}

/** The first page this staff member may open (the dashboard needs a permission too). */
export function firstPermitted(check: (perm: string) => boolean): string | null {
  for (const group of NAV) {
    for (const item of group.items) {
      const target = itemTarget(item, check);
      if (target !== null) return target;
    }
  }
  return null;
}
