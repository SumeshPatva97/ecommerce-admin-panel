import { Link } from 'react-router';

import { Card } from '@/components/admin/Layout';
import { Button, buttonClasses } from '@/components/ui/Button';
import { formatDateTime } from '@/lib/dates';
import { usePermission } from '@/lib/permissions';

import { historyPath, signed, variantLabel } from '../format';
import { TRANSACTION_LABELS, type LookupResult } from '../types';
import { StockBadge, StockFigures } from './InventoryBits';

/** What a scan found: the variant, its stock, its last moves and what to do next. */
export function LookupCard({ found, onClose }: { found: LookupResult; onClose: () => void }) {
  const canMove = usePermission('inventory.create');
  const canLabels = usePermission('barcodes.view');
  const canProducts = usePermission('products.view');
  const sku = encodeURIComponent(found.sku);
  return (
    <Card
      title={`Found ${found.sku}`}
      className="mb-6"
      actions={
        <Button variant="ghost" size="sm" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="flex flex-wrap items-start gap-4">
        {found.imageUrl !== null ? (
          <img
            src={found.imageUrl}
            alt=""
            className="h-20 w-20 shrink-0 rounded-sm border border-line-200 object-cover"
          />
        ) : null}
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            {canProducts ? (
              <Link to={`/products/${found.productId}`} className="font-semibold text-wine-800">
                {variantLabel(found)}
              </Link>
            ) : (
              <span className="font-semibold">{variantLabel(found)}</span>
            )}
            <StockBadge stock={found.inventory} />
            {found.status !== 'ACTIVE' && <span className="text-sm text-ink-600">Inactive</span>}
          </div>
          <p className="text-sm text-ink-600">
            SKU {found.sku}
            {found.barcode !== null && found.barcode !== found.sku
              ? ` · Barcode ${found.barcode}`
              : ''}
          </p>
          <StockFigures stock={found.inventory} />
        </div>
      </div>
      {found.recentTransactions.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-2 text-sm font-medium text-ink-600">Last changes</h3>
          <ul className="space-y-1 text-sm">
            {found.recentTransactions.map((t) => (
              <li key={t.id}>
                {formatDateTime(t.createdAt)} · {TRANSACTION_LABELS[t.type] ?? t.type}{' '}
                {signed(t.quantity)} · on hand {t.onHandAfter}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        <Link
          to={historyPath(found)}
          className={buttonClasses({ variant: 'secondary', size: 'sm' })}
        >
          History
        </Link>
        {canMove && (
          <Link
            to={`/inventory/movements/new?sku=${sku}`}
            className={buttonClasses({ size: 'sm' })}
          >
            Record movement
          </Link>
        )}
        {canLabels && (
          <Link
            to={`/barcodes?sku=${sku}`}
            className={buttonClasses({ variant: 'secondary', size: 'sm' })}
          >
            Print labels
          </Link>
        )}
      </div>
    </Card>
  );
}
