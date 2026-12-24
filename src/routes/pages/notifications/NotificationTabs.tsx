import { PageTabs } from '@/components/admin/Layout';
import { usePermission } from '@/lib/permissions';

/**
 * Notification templates and the delivery log are tabs of Settings (ADMIN_SITEMAP A-35, R-30);
 * each tab shows only with its permission.
 */
export function NotificationTabs() {
  const canSettings = usePermission('settings.view');
  const canNotifications = usePermission('notifications.view');
  return (
    <PageTabs
      tabs={[
        { to: '/settings', label: 'Settings', show: canSettings },
        { to: '/notifications/templates', label: 'Templates', show: canNotifications },
        { to: '/notifications/logs', label: 'Delivery log', show: canNotifications },
      ]}
    />
  );
}
