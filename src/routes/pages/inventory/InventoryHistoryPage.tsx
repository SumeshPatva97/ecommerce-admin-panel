import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  BarcodeImage,
  FilterLabel,
  filterInputClass,
  inventoryKeys,
  listTransactions,
  lookupCode,
  normalizeCode,
  REASON_LABELS,
  signed,
  SKU,
  StockBadge,
  StockFigures,
  ThresholdDialog,
  TRANSACTION_LABELS,
  TRANSACTION_TYPES,
  variantLabel,
  type Transaction,
  type TransactionsQuery,
} from '@/features/inventory';
import { LargerScreenNotice } from '@/features/staff';
import { isNotFound, STALE } from '@/lib/apiClient';
import { formatDateTime } from '@/lib/dates';
import { formatINR } from '@/lib/money';
import { usePermission } from '@/lib/permissions';
import { useSessionStore } from '@/stores/sessionStore';

import { NotFoundPage } from '../ErrorPages';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const FILTER_KEYS = ['type', 'from', 'to', 'actorId'];

function readQuery(params: URLSearchParams): TransactionsQuery {
  const type = TRANSACTION_TYPES.find((t) => t === params.get('type'));
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const actorId = params.get('actorId') ?? '';
  return {
    page: Math.max(1, Number(params.get('page')) || 1),
    ...(type !== undefined ? { type } : {}),
    ...(DATE.test(from) ? { from } : {}),
    ...(DATE.test(to) ? { to } : {}),
    ...(UUID.test(actorId) ? { actorId } : {}),
  };
}

const byName = (t: Transaction) =>
  t.createdBy === 'SYSTEM' ? 'System' : (t.createdBy.name ?? 'Staff member');

/** `/inventory/:variantId/history` — the immutable stock ledger of one variant (A-20). */
export function InventoryHistoryPage() {
  const { variantId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const myId = useSessionStore((state) => state.user?.id ?? null);
  const canMove = usePermission('inventory.create');
  const canUpdate = usePermission('inventory.update');
  const canBarcodes = usePermission('barcodes.view');
  const sku = normalizeCode(params.get('sku') ?? '');
  const query = readQuery(params);
  const [from, setFrom] = useState(query.from ?? '');
  const [to, setTo] = useState(query.to ?? '');
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const lookup = useQuery({
    queryKey: inventoryKeys.lookup(sku),
    queryFn: ({ signal }) => lookupCode(sku, signal),
    enabled: SKU.test(sku),
    staleTime: STALE.list,
  });
  // The SKU in the address only describes the page; it must belong to this variant.
  const variant = lookup.data?.variantId === variantId ? lookup.data : undefined;

  const history = useQuery({
    queryKey: inventoryKeys.transactions(variantId, query),
    queryFn: ({ signal }) => listTransactions(variantId, query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
    enabled: UUID.test(variantId),
  });

  if (!UUID.test(variantId)) return <NotFoundPage />;
  if (history.isError && isNotFound(history.error)) return <NotFoundPage />;

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === '') next.delete(key);
      else next.set(key, value);
    }
    next.delete('page');
    setParams(next);
  };
  const hrefWith = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === '') next.delete(key);
      else next.set(key, value);
    }
    if (!('page' in changes)) next.delete('page');
    const text = next.toString();
    const base = `/inventory/${variantId}/history`;
    return text === '' ? base : `${base}?${text}`;
  };
  const hrefFor = (n: number) => hrefWith({ page: n === 1 ? '' : String(n) });
  const applyDates = (event: FormEvent) => {
    event.preventDefault();
    update({ from, to });
  };
  const clearFilters = () => {
    setFrom('');
    setTo('');
    update({ type: '', from: '', to: '', actorId: '' });
  };
  const filtered = FILTER_KEYS.some((key) => params.get(key));
  const actorChoice = query.actorId === undefined ? '' : query.actorId === myId ? 'me' : 'other';
  const skuParam = encodeURIComponent(variant?.sku ?? sku);

  return (
    <>
      <PageHeader
        title={variant !== undefined ? variantLabel(variant) : 'Stock history'}
        back={{ to: '/inventory', label: 'Inventory' }}
        status={variant !== undefined ? <StockBadge stock={variant.inventory} /> : undefined}
        actions={
          variant !== undefined ? (
            <>
              {canMove && (
                <Link
                  to={`/inventory/movements/new?sku=${skuParam}`}
                  className={buttonClasses({ size: 'sm' })}
                >
                  Record movement
                </Link>
              )}
              {canBarcodes && (
                <Link
                  to={`/barcodes?sku=${skuParam}`}
                  className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                >
                  Print labels
                </Link>
              )}
            </>
          ) : undefined
        }
      />
      <LargerScreenNotice />
      {saved !== null && (
        <FormAlert tone="success" className="mb-4">
          {saved}
        </FormAlert>
      )}
      {variant !== undefined && (
        <Card
          title="Current stock"
          className="mb-6"
          actions={
            canUpdate ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSaved(null);
                  setEditing(true);
                }}
              >
                Change low-stock level
              </Button>
            ) : undefined
          }
        >
          <p className="mb-3 text-sm text-ink-600">
            SKU {variant.sku}
            {variant.barcode !== null && variant.barcode !== variant.sku
              ? ` · Barcode ${variant.barcode}`
              : ''}
          </p>
          <StockFigures stock={variant.inventory} />
          {canBarcodes && (
            <div className="mt-4">
              <h3 className="mb-2 text-sm font-medium text-ink-600">Barcode (Code 128)</h3>
              <BarcodeImage variantId={variant.variantId} value={variant.barcode ?? variant.sku} />
            </div>
          )}
        </Card>
      )}
      <form
        role="search"
        aria-label="Filter history"
        onSubmit={applyDates}
        className="mb-4 flex flex-wrap items-end gap-3"
      >
        <FilterLabel label="Type">
          <select
            value={query.type ?? ''}
            onChange={(event) => update({ type: event.target.value })}
            className={filterInputClass}
          >
            <option value="">All</option>
            {TRANSACTION_TYPES.map((t) => (
              <option key={t} value={t}>
                {TRANSACTION_LABELS[t]}
              </option>
            ))}
          </select>
        </FilterLabel>
        <FilterLabel label="Changed by">
          <select
            value={actorChoice}
            onChange={(event) =>
              update({ actorId: event.target.value === 'me' ? (myId ?? '') : '' })
            }
            className={filterInputClass}
          >
            <option value="">Anyone</option>
            {myId !== null && <option value="me">Me</option>}
            {actorChoice === 'other' && <option value="other">The chosen person</option>}
          </select>
        </FilterLabel>
        <FilterLabel label="From">
          <input
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => setFrom(event.target.value)}
            className={filterInputClass}
          />
        </FilterLabel>
        <FilterLabel label="To">
          <input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => setTo(event.target.value)}
            className={filterInputClass}
          />
        </FilterLabel>
        <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          Apply dates
        </button>
        {filtered && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </form>
      {history.isPending ? (
        <Skeleton className="h-64" />
      ) : history.isError ? (
        <ErrorState error={history.error} onRetry={() => void history.refetch()} />
      ) : history.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No changes match these filters' : 'No stock changes yet'}>
          {filtered ? 'Try other filters or clear them.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {history.data.meta?.totalItems ?? history.data.items.length} changes · history cannot be
            edited
          </p>
          <TableWrap label="Stock history">
            <thead>
              <tr>
                <th className={th}>When</th>
                <th className={th}>Type</th>
                <th className={th}>Change</th>
                <th className={th}>On hand after</th>
                <th className={th}>Reserved after</th>
                <th className={th}>Reason</th>
                <th className={th}>Reference</th>
                <th className={th}>Note</th>
                <th className={th}>By</th>
              </tr>
            </thead>
            <tbody>
              {history.data.items.map((t) => (
                <tr key={t.id}>
                  <td className={td}>{formatDateTime(t.createdAt)}</td>
                  <td className={td}>{TRANSACTION_LABELS[t.type] ?? t.type}</td>
                  <td className={td}>
                    <span className="font-semibold">{signed(t.quantity)}</span>
                    {t.onHandDelta === 0 && t.reservedDelta !== 0 && (
                      <span className="block text-ink-600">reserved</span>
                    )}
                  </td>
                  <td className={td}>{t.onHandAfter}</td>
                  <td className={td}>{t.reservedAfter}</td>
                  <td className={td}>
                    {t.reasonCode !== null ? (REASON_LABELS[t.reasonCode] ?? t.reasonCode) : '—'}
                  </td>
                  <td className={td}>
                    {t.orderNumber !== null ? `Order ${t.orderNumber}` : (t.reference ?? '—')}
                    {t.unitCost !== null && (
                      <span className="block text-ink-600">Cost {formatINR(t.unitCost)} each</span>
                    )}
                  </td>
                  <td className={td}>
                    <span className="break-words">{t.note ?? '—'}</span>
                  </td>
                  <td className={td}>
                    {t.createdBy === 'SYSTEM' ? (
                      'System'
                    ) : (
                      <Link
                        to={hrefWith({ actorId: t.createdBy.id })}
                        aria-label={`Only changes by ${byName(t)}`}
                        className="text-wine-800"
                      >
                        {byName(t)}
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination
            page={query.page ?? 1}
            totalPages={history.data.meta?.totalPages ?? 1}
            hrefFor={hrefFor}
          />
        </>
      )}
      {editing && variant !== undefined && (
        <ThresholdDialog
          variantId={variant.variantId}
          sku={variant.sku}
          stock={variant.inventory}
          onSaved={(result) => {
            void queryClient.invalidateQueries({ queryKey: inventoryKeys.all() });
            setSaved(
              result.lowStockThreshold === null
                ? `It now uses the store default (${result.effectiveThreshold}).`
                : `Low-stock level is now ${result.lowStockThreshold}.`,
            );
          }}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}
