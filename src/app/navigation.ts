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
    label: 'Sales',
    items: [
      { label: 'Orders', to: '/orders', perm: 'orders.view' },
      {
        label: 'Shipments',
        to: '/shipments',
        perm: 'shipping.view',
        alt: [{ to: '/shipping/methods', perm: 'shipping.view' }],
      },
      {
        label: 'Refunds & payments',
        to: '/refunds',
        perm: 'refunds.view',
        alt: [{ to: '/payments', perm: 'payments.view' }],
      },
      { label: 'Customers', to: '/customers', perm: 'customers.view' },
    ],
  },
  {
    label: 'Catalog',
    items: [
      { label: 'Products', to: '/products', perm: 'products.view' },
      {
        label: 'Categories & brands',
        to: '/categories',
        perm: 'categories.view',
        alt: [
          { to: '/brands', perm: 'brands.view' },
          { to: '/collections', perm: 'collections.view' },
        ],
      },
      { label: 'Attributes', to: '/attributes', perm: 'attributes.view' },
      // Inventory & barcodes (AD-4) sit under Catalog, as in ADMIN_SITEMAP A-18 … A-21.
      {
        label: 'Inventory',
        to: '/inventory',
        perm: 'inventory.view',
        alt: [{ to: '/inventory/low-stock', perm: 'inventory.view' }],
      },
      { label: 'Barcodes & labels', to: '/barcodes', perm: 'barcodes.view' },
      { label: 'Reviews', to: '/reviews', perm: 'reviews.view' },
    ],
  },
  {
    label: 'Marketing',
    items: [
      { label: 'Coupons', to: '/coupons', perm: 'coupons.view' },
      { label: 'Promotions', to: '/promotions', perm: 'promotions.view' },
      {
        label: 'Banners & CMS',
        to: '/banners',
        perm: 'banners.view',
        alt: [
          { to: '/cms/blocks', perm: 'cms.view' },
          { to: '/cms/pages', perm: 'cms.view' },
        ],
      },
    ],
  },
  {
    label: 'Finance',
    items: [
      {
        label: 'GST & tax',
        to: '/tax/rates',
        perm: 'tax.view',
        // Its tabs, so the item stays marked on each of them.
        alt: [
          { to: '/tax/hsn-codes', perm: 'tax.view' },
          { to: '/tax/assignments', perm: 'tax.view' },
          { to: '/tax/settings', perm: 'tax.view' },
        ],
      },
      { label: 'Reports', to: '/reports', perm: 'reports.view' },
    ],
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
      {
        label: 'Settings',
        to: '/settings',
        perm: 'settings.view',
        // Notification templates and the delivery log are tabs of Settings (ADMIN_SITEMAP).
        alt: [
          { to: '/notifications/templates', perm: 'notifications.view' },
          { to: '/notifications/logs', perm: 'notifications.view' },
        ],
      },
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
