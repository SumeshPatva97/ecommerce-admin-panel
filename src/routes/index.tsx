import type { RouteObject } from 'react-router';

import { RequireGuest, RequirePermission, RequireStaffAuth } from './guards';
import { NotFoundPage } from './pages/ErrorPages';
import { PageLoading } from './pages/PageLoading';

/**
 * Admin routes (FRONTEND_STRUCTURE.md §8.1). Pages are lazy route modules. Module routes are added
 * with their milestone, each inside `RequirePermission` with the key of its sidebar item.
 */
/** Pages that need `perm`: without it the shell shows "You do not have access". */
function guarded(perm: string, children: RouteObject[]): RouteObject {
  return { element: <RequirePermission perm={perm} />, children };
}

export const routes: RouteObject[] = [
  {
    HydrateFallback: () => <PageLoading />,
    children: [
      {
        Component: RequireGuest,
        children: [
          {
            path: 'login',
            lazy: async () => ({ Component: (await import('./pages/AuthPages')).LoginPage }),
          },
          {
            path: 'forgot-password',
            lazy: async () => ({
              Component: (await import('./pages/AuthPages')).ForgotPasswordPage,
            }),
          },
          // Accepting an invitation signs in; the guard then takes the new staff member inside.
          {
            path: 'accept-invite',
            lazy: async () => {
              const { NewPasswordPage } = await import('./pages/AuthPages');
              return { Component: () => <NewPasswordPage purpose="invite" /> };
            },
          },
        ],
      },
      {
        path: 'reset-password',
        lazy: async () => {
          const { NewPasswordPage } = await import('./pages/AuthPages');
          return { Component: () => <NewPasswordPage purpose="reset" /> };
        },
      },
      {
        Component: RequireStaffAuth,
        children: [
          {
            lazy: async () => ({
              Component: (await import('./layouts/AdminShell')).AdminShell,
            }),
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import('./pages/DashboardPage')).StartPage,
                }),
              },
              {
                path: 'profile',
                lazy: async () => ({
                  Component: (await import('./pages/ProfilePage')).ProfilePage,
                }),
              },
              // Orders (AD-6, first part). Controls inside check orders.update / .approve.
              guarded('orders.view', [
                {
                  path: 'orders',
                  lazy: async () => ({
                    Component: (await import('./pages/orders/OrderListPage')).OrderListPage,
                  }),
                },
                {
                  path: 'orders/:orderId',
                  lazy: async () => ({
                    Component: (await import('./pages/orders/OrderDetailPage')).OrderDetailPage,
                  }),
                },
              ]),
              guarded('shipping.view', [
                {
                  path: 'shipments',
                  lazy: async () => ({
                    Component: (await import('./pages/shipments/ShipmentListPage'))
                      .ShipmentListPage,
                  }),
                },
                {
                  path: 'shipments/:shipmentId',
                  lazy: async () => ({
                    Component: (await import('./pages/shipments/ShipmentDetailPage'))
                      .ShipmentDetailPage,
                  }),
                },
                {
                  path: 'shipping/methods',
                  lazy: async () => ({
                    Component: (await import('./pages/shipments/ShippingMethodsPages'))
                      .ShippingMethodListPage,
                  }),
                },
                {
                  path: 'shipping/methods/:methodId',
                  lazy: async () => ({
                    Component: (await import('./pages/shipments/ShippingMethodsPages'))
                      .ShippingMethodEditPage,
                  }),
                },
              ]),
              guarded('shipping.create', [
                {
                  path: 'shipments/new',
                  lazy: async () => ({
                    Component: (await import('./pages/shipments/ShipmentCreatePage'))
                      .ShipmentCreatePage,
                  }),
                },
                {
                  path: 'shipping/methods/new',
                  lazy: async () => ({
                    Component: (await import('./pages/shipments/ShippingMethodsPages'))
                      .ShippingMethodEditPage,
                  }),
                },
              ]),
              // Refunds and payments (AD-6). Money actions check their own permissions.
              guarded('refunds.view', [
                {
                  path: 'refunds',
                  lazy: async () => ({
                    Component: (await import('./pages/payments/RefundListPage')).RefundListPage,
                  }),
                },
                {
                  path: 'refunds/:refundId',
                  lazy: async () => ({
                    Component: (await import('./pages/payments/RefundDetailPage')).RefundDetailPage,
                  }),
                },
              ]),
              guarded('refunds.create', [
                {
                  path: 'refunds/new',
                  lazy: async () => ({
                    Component: (await import('./pages/payments/CreateRefundPage')).CreateRefundPage,
                  }),
                },
              ]),
              guarded('payments.view', [
                {
                  path: 'payments',
                  lazy: async () => ({
                    Component: (await import('./pages/payments/PaymentListPage')).PaymentListPage,
                  }),
                },
                {
                  path: 'payments/:paymentId',
                  lazy: async () => ({
                    Component: (await import('./pages/payments/PaymentDetailPage'))
                      .PaymentDetailPage,
                  }),
                },
              ]),
              guarded('customers.view', [
                {
                  path: 'customers',
                  lazy: async () => ({
                    Component: (await import('./pages/customers/CustomerListPage'))
                      .CustomerListPage,
                  }),
                },
                {
                  path: 'customers/:customerId',
                  lazy: async () => ({
                    Component: (await import('./pages/customers/CustomerDetailPage'))
                      .CustomerDetailPage,
                  }),
                },
              ]),
              // Products (AD-3). Controls inside check products.update / .delete themselves.
              guarded('products.view', [
                {
                  path: 'products',
                  lazy: async () => ({
                    Component: (await import('./pages/products/ProductListPage')).ProductListPage,
                  }),
                },
                {
                  path: 'products/:productId',
                  lazy: async () => ({
                    Component: (await import('./pages/products/ProductEditPage')).ProductEditPage,
                  }),
                },
              ]),
              guarded('products.create', [
                {
                  path: 'products/new',
                  lazy: async () => ({
                    Component: (await import('./pages/products/ProductCreatePage'))
                      .ProductCreatePage,
                  }),
                },
              ]),
              // Inventory & barcodes (AD-4). Movement and history pages are reached from links.
              guarded('inventory.view', [
                {
                  path: 'inventory',
                  lazy: async () => ({
                    Component: (await import('./pages/inventory/InventoryListPage'))
                      .InventoryListPage,
                  }),
                },
                {
                  path: 'inventory/low-stock',
                  lazy: async () => ({
                    Component: (await import('./pages/inventory/InventoryListPage')).LowStockPage,
                  }),
                },
                {
                  path: 'inventory/:variantId/history',
                  lazy: async () => ({
                    Component: (await import('./pages/inventory/InventoryHistoryPage'))
                      .InventoryHistoryPage,
                  }),
                },
              ]),
              guarded('inventory.create', [
                {
                  path: 'inventory/movements/new',
                  lazy: async () => ({
                    Component: (await import('./pages/inventory/StockMovementPage'))
                      .StockMovementPage,
                  }),
                },
              ]),
              guarded('barcodes.view', [
                {
                  path: 'barcodes',
                  lazy: async () => ({
                    Component: (await import('./pages/inventory/BarcodesPage')).BarcodesPage,
                  }),
                },
              ]),
              // Catalog masters (AD-2). `…/new` sits in its own `*.create` group, as with roles.
              guarded('categories.view', [
                {
                  path: 'categories',
                  lazy: async () => ({
                    Component: (await import('./pages/catalog/CategoriesPages')).CategoriesPage,
                  }),
                },
                {
                  path: 'categories/:categoryId',
                  lazy: async () => ({
                    Component: (await import('./pages/catalog/CategoriesPages')).CategoryEditPage,
                  }),
                },
              ]),
              guarded('categories.create', [
                {
                  path: 'categories/new',
                  lazy: async () => ({
                    Component: (await import('./pages/catalog/CategoriesPages')).CategoryEditPage,
                  }),
                },
              ]),
              guarded('brands.view', [
                {
                  path: 'brands',
                  lazy: async () => ({
                    Component: (await import('./pages/catalog/BrandsPages')).BrandsListPage,
                  }),
                },
                {
                  path: 'brands/:brandId',
                  lazy: async () => ({
                    Component: (await import('./pages/catalog/BrandsPages')).BrandEditPage,
                  }),
                },
              ]),
              guarded('brands.create', [
                {
                  path: 'brands/new',
                  lazy: async () => ({
                    Component: (await import('./pages/catalog/BrandsPages')).BrandEditPage,
                  }),
                },
              ]),
              guarded('collections.view', [
                {
                  path: 'collections',
                  lazy: async () => ({
                    Component: (await import('./pages/catalog/CollectionsPages'))
                      .CollectionsListPage,
                  }),
                },
                {
                  path: 'collections/:collectionId',
                  lazy: async () => ({
                    Component: (await import('./pages/catalog/CollectionsPages'))
                      .CollectionEditPage,
                  }),
                },
              ]),
              guarded('collections.create', [
                {
                  path: 'collections/new',
                  lazy: async () => ({
                    Component: (await import('./pages/catalog/CollectionsPages'))
                      .CollectionEditPage,
                  }),
                },
              ]),
              guarded('attributes.view', [
                {
                  path: 'attributes',
                  lazy: async () => ({
                    Component: (await import('./pages/catalog/AttributesPages')).AttributesListPage,
                  }),
                },
                {
                  path: 'attributes/:attributeId',
                  lazy: async () => ({
                    Component: (await import('./pages/catalog/AttributesPages')).AttributeEditPage,
                  }),
                },
              ]),
              guarded('attributes.create', [
                {
                  path: 'attributes/new',
                  lazy: async () => ({
                    Component: (await import('./pages/catalog/AttributesPages')).AttributeEditPage,
                  }),
                },
              ]),
              // Administration (AD-1). Each page sits behind the key of its menu item.
              guarded('admin_users.view', [
                {
                  path: 'admin-users',
                  lazy: async () => ({
                    Component: (await import('./pages/staff/StaffListPage')).StaffListPage,
                  }),
                },
                {
                  path: 'admin-users/:userId',
                  lazy: async () => ({
                    Component: (await import('./pages/staff/StaffDetailPage')).StaffDetailPage,
                  }),
                },
              ]),
              guarded('admin_users.create', [
                {
                  // react-router ranks this static path above `admin-users/:userId`.
                  path: 'admin-users/new',
                  lazy: async () => ({
                    Component: (await import('./pages/staff/InviteStaffPage')).InviteStaffPage,
                  }),
                },
              ]),
              guarded('roles.view', [
                {
                  path: 'roles',
                  lazy: async () => ({
                    Component: (await import('./pages/staff/RolesPages')).RolesListPage,
                  }),
                },
                {
                  path: 'roles/:roleId',
                  lazy: async () => ({
                    Component: (await import('./pages/staff/RolesPages')).RoleEditPage,
                  }),
                },
              ]),
              guarded('roles.create', [
                {
                  path: 'roles/new',
                  lazy: async () => ({
                    Component: (await import('./pages/staff/RolesPages')).RoleEditPage,
                  }),
                },
              ]),
              guarded('audit_logs.view', [
                {
                  path: 'audit-logs',
                  lazy: async () => ({
                    Component: (await import('./pages/AuditLogsPage')).AuditLogsPage,
                  }),
                },
              ]),
              // Reports (AD-8), under Finance. The export status page needs reports.export.
              guarded('reports.view', [
                {
                  path: 'reports',
                  lazy: async () => ({
                    Component: (await import('./pages/reports/ReportsIndexPage')).ReportsIndexPage,
                  }),
                },
                {
                  path: 'reports/:reportKey',
                  lazy: async () => ({
                    Component: (await import('./pages/reports/ReportPage')).ReportPage,
                  }),
                },
              ]),
              guarded('reports.export', [
                {
                  path: 'reports/exports/:exportId',
                  lazy: async () => ({
                    Component: (await import('./pages/reports/ReportExportPage')).ReportExportPage,
                  }),
                },
              ]),
              // Coupons and promotions (AD-5), under Marketing.
              guarded('coupons.view', [
                {
                  path: 'coupons',
                  lazy: async () => ({
                    Component: (await import('./pages/marketing/CouponsPages')).CouponListPage,
                  }),
                },
                {
                  path: 'coupons/:couponId',
                  lazy: async () => ({
                    Component: (await import('./pages/marketing/CouponsPages')).CouponEditPage,
                  }),
                },
              ]),
              guarded('coupons.create', [
                {
                  path: 'coupons/new',
                  lazy: async () => ({
                    Component: (await import('./pages/marketing/CouponsPages')).CouponEditPage,
                  }),
                },
              ]),
              guarded('promotions.view', [
                {
                  path: 'promotions',
                  lazy: async () => ({
                    Component: (await import('./pages/marketing/PromotionsPages'))
                      .PromotionListPage,
                  }),
                },
                {
                  path: 'promotions/:promotionId',
                  lazy: async () => ({
                    Component: (await import('./pages/marketing/PromotionsPages'))
                      .PromotionEditPage,
                  }),
                },
              ]),
              guarded('promotions.create', [
                {
                  path: 'promotions/new',
                  lazy: async () => ({
                    Component: (await import('./pages/marketing/PromotionsPages'))
                      .PromotionEditPage,
                  }),
                },
              ]),
              // Banners and CMS (AD-7), under Marketing. `…/new` in its own create group.
              guarded('banners.view', [
                {
                  path: 'banners',
                  lazy: async () => ({
                    Component: (await import('./pages/cms/BannersPages')).BannersListPage,
                  }),
                },
                {
                  path: 'banners/:bannerId',
                  lazy: async () => ({
                    Component: (await import('./pages/cms/BannersPages')).BannerEditPage,
                  }),
                },
              ]),
              guarded('banners.create', [
                {
                  path: 'banners/new',
                  lazy: async () => ({
                    Component: (await import('./pages/cms/BannersPages')).BannerEditPage,
                  }),
                },
              ]),
              guarded('cms.view', [
                {
                  path: 'cms/blocks',
                  lazy: async () => ({
                    Component: (await import('./pages/cms/BlocksPages')).BlocksListPage,
                  }),
                },
                {
                  path: 'cms/blocks/:blockId',
                  lazy: async () => ({
                    Component: (await import('./pages/cms/BlocksPages')).BlockEditPage,
                  }),
                },
                {
                  path: 'cms/pages',
                  lazy: async () => ({
                    Component: (await import('./pages/cms/CmsPagesPages')).CmsPagesListPage,
                  }),
                },
                {
                  path: 'cms/pages/:pageId',
                  lazy: async () => ({
                    Component: (await import('./pages/cms/CmsPagesPages')).CmsPageEditPage,
                  }),
                },
              ]),
              guarded('cms.create', [
                {
                  path: 'cms/blocks/new',
                  lazy: async () => ({
                    Component: (await import('./pages/cms/BlocksPages')).BlockEditPage,
                  }),
                },
                {
                  path: 'cms/pages/new',
                  lazy: async () => ({
                    Component: (await import('./pages/cms/CmsPagesPages')).CmsPageEditPage,
                  }),
                },
              ]),
              // Notifications (AD-7): templates and delivery log, tabs of Settings.
              guarded('notifications.view', [
                {
                  path: 'notifications/templates',
                  lazy: async () => ({
                    Component: (await import('./pages/notifications/NotificationTemplateListPage'))
                      .NotificationTemplateListPage,
                  }),
                },
                {
                  path: 'notifications/templates/:templateId',
                  lazy: async () => ({
                    Component: (
                      await import('./pages/notifications/NotificationTemplateDetailPage')
                    ).NotificationTemplateDetailPage,
                  }),
                },
                {
                  path: 'notifications/logs',
                  lazy: async () => ({
                    Component: (await import('./pages/notifications/NotificationLogListPage'))
                      .NotificationLogListPage,
                  }),
                },
              ]),
              // Reviews (AD-7): moderation.
              guarded('reviews.view', [
                {
                  path: 'reviews',
                  lazy: async () => ({
                    Component: (await import('./pages/reviews/ReviewListPage')).ReviewListPage,
                  }),
                },
              ]),
              guarded('settings.view', [
                {
                  path: 'settings',
                  lazy: async () => ({
                    Component: (await import('./pages/settings/SettingsPage')).SettingsPage,
                  }),
                },
              ]),
              // Finance › GST & tax (AD-2): four tabs, all behind tax.view.
              guarded('tax.view', [
                {
                  path: 'tax/rates',
                  lazy: async () => ({
                    Component: (await import('./pages/settings/TaxRatesPage')).TaxRatesPage,
                  }),
                },
                {
                  path: 'tax/hsn-codes',
                  lazy: async () => ({
                    Component: (await import('./pages/settings/HsnCodesPage')).HsnCodesPage,
                  }),
                },
                {
                  path: 'tax/assignments',
                  lazy: async () => ({
                    Component: (await import('./pages/settings/TaxAssignmentsPage'))
                      .TaxAssignmentsPage,
                  }),
                },
                {
                  path: 'tax/settings',
                  lazy: async () => ({
                    Component: (await import('./pages/settings/GstSettingsPage')).GstSettingsPage,
                  }),
                },
              ]),
              { path: '*', Component: NotFoundPage },
            ],
          },
        ],
      },
    ],
  },
];
