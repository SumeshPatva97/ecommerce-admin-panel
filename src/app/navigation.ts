/**
 * The sidebar — single source for the menu and the route guards (FRONTEND_STRUCTURE.md §8.2,
 * ADMIN_SITEMAP.md §2, Phase 2 grouping R-30). An item lists the permission its route needs;
 * the same key guards the route, so hiding an item and blocking its page cannot diverge.
 *
 * Only modules that are built are listed; each milestone (AD-2 … AD-8) adds its own entries.
 */
export type NavItem = { label: string; to: string; perm: string };
export type NavGroup = { label: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ label: 'Dashboard', to: '/', perm: 'dashboard.view' }],
  },
];

/** The first page this staff member may open (the dashboard needs a permission too). */
export function firstPermitted(check: (perm: string) => boolean): string | null {
  for (const group of NAV) {
    for (const item of group.items) if (check(item.perm)) return item.to;
  }
  return null;
}
