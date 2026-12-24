import { useState } from 'react';
import { useNavigate } from 'react-router';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Card } from '@/components/admin/Layout';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { useReauth } from '@/features/auth';
import { formatDateTime } from '@/lib/dates';
import { toPaise } from '@/lib/money';
import { usePermission } from '@/lib/permissions';

import { changeProductStatus, deleteProduct } from '../api';
import { useProductCache } from '../hooks';
import {
  PRODUCT_STATUS_LABELS,
  STATUS_TRANSITIONS,
  type AdminProduct,
  type ProductStatus,
} from '../types';
import { ProductStatusBadge } from './ProductBits';

const ACTION: Record<ProductStatus, { label: string; danger: boolean; reason: boolean }> = {
  ACTIVE: { label: 'Publish', danger: false, reason: false },
  INACTIVE: { label: 'Unpublish', danger: false, reason: false },
  ARCHIVED: { label: 'Archive', danger: true, reason: true },
  DRAFT: { label: 'Restore as draft', danger: false, reason: false },
};

const CONSEQUENCES: Record<ProductStatus, string[]> = {
  ACTIVE: [
    'The product appears in the shop and can be bought.',
    'The server checks the publish requirements first.',
  ],
  INACTIVE: ['The product is hidden from the shop; nothing else changes.'],
  ARCHIVED: [
    'The product is hidden and kept only for records.',
    'It can be restored later as a draft.',
  ],
  DRAFT: ['The product comes back as a draft, hidden from the shop.'],
};

/** What the publish gate checks (products.rules.ts `evaluatePublishGate`), as far as we can see. */
function checklist(product: AdminProduct): { label: string; ok: boolean }[] {
  const sellable = product.variants.some((v) => {
    const sp = toPaise(v.sellingPrice);
    const mrp = toPaise(v.mrp);
    return v.status === 'ACTIVE' && sp !== null && mrp !== null && sp > 0 && sp <= mrp;
  });
  return [
    { label: 'At least one active variant with a valid price', ok: sellable },
    { label: 'At least one image', ok: product.images.length > 0 },
    { label: 'A GST rate applies (HSN code or category)', ok: product.tax !== null },
  ];
}

/** Status tab: publish, unpublish, archive, restore; delete. */
export function StatusTab({ product }: { product: AdminProduct }) {
  const canUpdate = usePermission('products.update');
  const canDelete = usePermission('products.delete');
  const withReauth = useReauth();
  const cache = useProductCache();
  const navigate = useNavigate();
  const [pending, setPending] = useState<ProductStatus | 'delete' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const items = checklist(product);
  const transitions = STATUS_TRANSITIONS[product.status];

  const dialog = (() => {
    if (pending === null) return null;
    const close = () => setPending(null);
    if (pending === 'delete') {
      return (
        <ConfirmDialog
          title={`Delete ${product.name}?`}
          consequences={[
            'The product and its variants are removed from the shop and from this list.',
            'Its name, web address and SKUs stay reserved and cannot be reused.',
            'Past orders keep their copy of the product.',
          ]}
          confirmLabel="Delete product"
          danger
          onClose={close}
          onConfirm={async () => {
            await withReauth(() => deleteProduct(product.id));
            // Leave the page first: forgetting it while it is open makes it fetch the
            // deleted product again (a 404 seen in the 2026-12-24 live check).
            await navigate('/products', { replace: true });
            cache.forget(product.id);
          }}
        />
      );
    }
    const action = ACTION[pending];
    return (
      <ConfirmDialog
        title={`${action.label} ${product.name}?`}
        consequences={CONSEQUENCES[pending]}
        confirmLabel={action.label}
        withReason={action.reason}
        danger={action.danger}
        onClose={close}
        onConfirm={async (reason) => {
          await withReauth(() => changeProductStatus(product.id, pending, reason));
          await cache.refresh(product.id);
          setNotice(`Status changed to ${PRODUCT_STATUS_LABELS[pending]}.`);
        }}
      />
    );
  })();

  return (
    <div className="max-w-4xl space-y-6">
      {notice !== null && <FormAlert tone="success">{notice}</FormAlert>}
      <Card title="Status">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-ink-600">Now</dt>
          <dd>
            <ProductStatusBadge status={product.status} />
          </dd>
          <dt className="text-ink-600">First published</dt>
          <dd>{product.publishedAt !== null ? formatDateTime(product.publishedAt) : 'Never'}</dd>
          <dt className="text-ink-600">Created</dt>
          <dd>{formatDateTime(product.audit.createdAt)}</dd>
          <dt className="text-ink-600">Last changed</dt>
          <dd>{formatDateTime(product.audit.updatedAt)}</dd>
        </dl>
        {product.status !== 'ACTIVE' && (
          <>
            <h3 className="mb-2 mt-5 text-base font-semibold">Before publishing</h3>
            <ul className="space-y-1 text-sm">
              {items.map((item) => (
                <li key={item.label} className={item.ok ? 'text-success-800' : 'text-danger-600'}>
                  <span aria-hidden="true">{item.ok ? '✓ ' : '✗ '}</span>
                  <span className="sr-only">{item.ok ? 'Done: ' : 'Missing: '}</span>
                  {item.label}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-ink-600">
              The server also checks the category is active and every required attribute has a
              value.
            </p>
          </>
        )}
        {canUpdate && (
          <div className="mt-5 flex flex-wrap gap-3">
            {transitions.map((to) => (
              <Button
                key={to}
                variant={ACTION[to].danger ? 'secondary' : 'primary'}
                size="sm"
                onClick={() => {
                  setNotice(null);
                  setPending(to);
                }}
              >
                {ACTION[to].label}
              </Button>
            ))}
          </div>
        )}
      </Card>
      {canDelete && (
        <Card title="Delete">
          <p className="text-sm text-ink-600">
            Deleting cannot be undone from the panel. Products with unpaid orders holding stock
            cannot be deleted.
          </p>
          <Button className="mt-4" variant="danger" size="sm" onClick={() => setPending('delete')}>
            Delete product
          </Button>
        </Card>
      )}
      {dialog}
    </div>
  );
}
