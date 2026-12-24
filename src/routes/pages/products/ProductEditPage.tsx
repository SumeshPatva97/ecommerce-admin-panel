import { useLocation, useParams, useSearchParams, Link } from 'react-router';

import { PageHeader } from '@/components/admin/Layout';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  BasicsTab,
  CategoryTab,
  ImagesTab,
  PricingTab,
  PRODUCT_TYPE_LABELS,
  ProductStatusBadge,
  SeoTab,
  StatusTab,
  useProduct,
  VariantsTab,
  WarningList,
  type ApiWarning,
} from '@/features/products';
import { LargerScreenNotice } from '@/features/staff';
import { isNotFound } from '@/lib/apiClient';
import { cn } from '@/lib/cn';
import { usePermission } from '@/lib/permissions';

import { NotFoundPage } from '../ErrorPages';

/** Editor tabs (ADMIN_SITEMAP.md A-13); `?tab=` keeps the tab in the address. */
const TABS = [
  { id: 'basics', label: 'Basics' },
  { id: 'category', label: 'Category & attributes' },
  { id: 'variants', label: 'Variants' },
  { id: 'images', label: 'Images' },
  { id: 'pricing', label: 'Pricing & tax' },
  { id: 'seo', label: 'SEO & legal' },
  { id: 'status', label: 'Status' },
] as const;
type TabId = (typeof TABS)[number]['id'];

/** `/products/:productId?tab=` — the product editor. */
export function ProductEditPage() {
  const { productId = '' } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const created = (location.state as { created?: ApiWarning[] } | null)?.created;
  const canUpdate = usePermission('products.update');
  const product = useProduct(productId);
  const tab: TabId = TABS.find((t) => t.id === params.get('tab'))?.id ?? 'basics';

  if (product.isPending) return <Skeleton className="h-96" />;
  if (product.isError) {
    if (isNotFound(product.error)) return <NotFoundPage />;
    return <ErrorState error={product.error} onRetry={() => void product.refetch()} />;
  }
  const p = product.data;

  return (
    <>
      <PageHeader
        title={p.name}
        back={{ to: '/products', label: 'Products' }}
        status={
          <>
            <ProductStatusBadge status={p.status} />
            <Badge tone="muted">{PRODUCT_TYPE_LABELS[p.productType]}</Badge>
          </>
        }
      />
      <LargerScreenNotice />
      {created !== undefined && (
        <FormAlert tone="success" className="mb-6">
          Product saved as a draft.
          <WarningList warnings={created.filter((w) => w.code !== 'INITIAL_STOCK_NOT_APPLIED')} />
        </FormAlert>
      )}
      {!canUpdate && (
        <FormAlert tone="info" className="mb-6">
          You can see this product but not change it.
        </FormAlert>
      )}
      <nav aria-label="Product sections" className="mb-6 overflow-x-auto border-b border-line-200">
        <ul className="flex gap-1">
          {TABS.map((t) => (
            <li key={t.id}>
              <Link
                to={`?tab=${t.id}`}
                replace
                aria-current={t.id === tab ? 'page' : undefined}
                className={cn(
                  '-mb-px inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-4 text-sm no-underline',
                  t.id === tab
                    ? 'border-wine-700 font-semibold text-wine-800'
                    : 'border-transparent text-ink-600 hover:text-ink-900',
                )}
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {tab === 'basics' && <BasicsTab product={p} canEdit={canUpdate} />}
      {tab === 'category' && <CategoryTab product={p} canEdit={canUpdate} />}
      {tab === 'variants' && <VariantsTab product={p} />}
      {tab === 'images' && <ImagesTab product={p} />}
      {tab === 'pricing' && <PricingTab product={p} canEdit={canUpdate} />}
      {tab === 'seo' && <SeoTab product={p} canEdit={canUpdate} />}
      {tab === 'status' && <StatusTab product={p} />}
    </>
  );
}
