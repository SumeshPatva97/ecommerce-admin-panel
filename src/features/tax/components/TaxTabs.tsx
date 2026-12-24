import { PageTabs } from '@/components/admin/Layout';
import { usePermission } from '@/lib/permissions';

/** Tabs of GST & tax (ADMIN_SITEMAP.md A-29); every tab needs `tax.view`. */
export function TaxTabs() {
  const canView = usePermission('tax.view');
  return (
    <PageTabs
      tabs={[
        { to: '/tax/rates', label: 'Rates', show: canView },
        { to: '/tax/hsn-codes', label: 'HSN codes', show: canView },
        { to: '/tax/assignments', label: 'Assignments', show: canView },
        { to: '/tax/settings', label: 'GST settings', show: canView },
      ]}
    />
  );
}
