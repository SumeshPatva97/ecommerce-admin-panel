import { PageTabs } from '@/components/admin/Layout';

/**
 * Shipping methods is a tab of Shipments (ADMIN_PANEL_LAYOUT.md R-30). Both tabs need
 * `shipping.view`, so they always show together.
 */
export function ShipmentTabs() {
  return (
    <PageTabs
      tabs={[
        { to: '/shipments', label: 'Shipments', show: true },
        { to: '/shipping/methods', label: 'Shipping methods', show: true },
      ]}
    />
  );
}
