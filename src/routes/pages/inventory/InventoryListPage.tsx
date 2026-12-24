import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  FilterLabel,
  filterInputClass,
  historyPath,
  INVENTORY_SORT_LABELS,
  INVENTORY_SORTS,
  inventoryKeys,
  InventoryTabs,
  listInventory,
  LookupCard,
  ScanField,
  STOCK_FILTER_LABELS,
  STOCK_FILTERS,
  StockBadge,
  thresholdText,
  ThresholdDialog,
  type InventoryItem,
  type InventoryQuery,
  type LookupResult,
} from '@/features/inventory';
import { useBrandOptions, useCategoryOptions } from '@/features/products';
import { LargerScreenNotice } from '@/features/staff';
import { STALE } from '@/lib/apiClient';
import { formatINR } from '@/lib/money';
import { usePermission } from '@/lib/permissions';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILTER_KEYS = ['q', 'categoryId', 'brandId', 'stock'];

const pick = <T extends string>(list: readonly T[], value: string | null): T | undefined =>
  list.find((item) => item === value);

/** Only values the API accepts go into the query; anything else in the address is ignored. */
function readQuery(params: URLSearchParams, lowStock: boolean): InventoryQuery {
  const q = params.get('q')?.trim() ?? '';
  const stock = lowStock ? undefined : pick(STOCK_FILTERS, params.get('stock'));
  const sort = pick(INVENTORY_SORTS, params.get('sort'));
  const categoryId = params.get('categoryId') ?? '';
  const brandId = params.get('brandId') ?? '';
  return {
    page: Math.max(1, Number(params.get('page')) || 1),
    ...(lowStock ? { lowStock: true } : {}),
    ...(q !== '' ? { q: q.slice(0, 100) } : {}),
    ...(UUID.test(categoryId) ? { categoryId } : {}),
    ...(UUID.test(brandId) ? { brandId } : {}),
    ...(stock !== undefined ? { stock } : {}),
    ...(sort !== undefined && sort !== 'sku' ? { sort } : {}),
  };
}

const countText = (n: number) => `${n} ${n === 1 ? 'variant' : 'variants'}`;

/** `/inventory` — stock of every variant (ADMIN_SITEMAP.md A-18). */
export function InventoryListPage() {
  return <InventoryList lowStock={false} />;
}

/** `/inventory/low-stock` — variants at or below their low-stock level, out of stock included. */
export function LowStockPage() {
  return <InventoryList lowStock />;
}

function InventoryList({ lowStock }: { lowStock: boolean }) {
  const basePath = lowStock ? '/inventory/low-stock' : '/inventory';
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canMove = usePermission('inventory.create');
  const canUpdate = usePermission('inventory.update');
  const canLabels = usePermission('barcodes.view');
  const query = readQuery(params, lowStock);
  const [search, setSearch] = useState(query.q ?? '');
  const [found, setFound] = useState<LookupResult | null>(null);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [selected, setSelected] = useState<Map<string, string>>(new Map());
  const categories = useCategoryOptions();
  const brands = useBrandOptions();

  const stock = useQuery({
    queryKey: inventoryKeys.list(query),
    queryFn: ({ signal }) => listInventory(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === '') next.delete(key);
      else next.set(key, value);
    }
    next.delete('page');
    setSelected(new Map());
    setParams(next);
  };
  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    update({ q: search.trim() });
  };
  const clearFilters = () => {
    setSearch('');
    setSelected(new Map());
    setParams(new URLSearchParams());
  };
  const hrefFor = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('page');
    else next.set('page', String(n));
    const text = next.toString();
    return text === '' ? basePath : `${basePath}?${text}`;
  };
  const filtered = FILTER_KEYS.some((key) => params.get(key));
  const items = stock.data?.items ?? [];
  const showValue = items.some((item) => item.stockValue !== undefined);
  const allSelected = items.length > 0 && items.every((item) => selected.has(item.variantId));

  const toggle = (item: InventoryItem) => {
    setSelected((current) => {
      const next = new Map(current);
      if (next.has(item.variantId)) next.delete(item.variantId);
      else next.set(item.variantId, item.sku);
      return next;
    });
  };
  const toggleAll = () => {
    setSelected(allSelected ? new Map() : new Map(items.map((item) => [item.variantId, item.sku])));
  };
  const selectedSkus = encodeURIComponent([...selected.values()].join(','));

  return (
    <>
      <PageHeader
        title={lowStock ? 'Low stock' : 'Inventory'}
        actions={
          <>
            {canMove && (
              <Link to="/inventory/movements/new" className={buttonClasses({ size: 'sm' })}>
                Record movement
              </Link>
            )}
            {canLabels && (
              <Link to="/barcodes" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
                Barcodes & labels
              </Link>
            )}
          </>
        }
      />
      <InventoryTabs />
      <LargerScreenNotice />
      <Card title="Find by SKU or barcode" className="mb-6">
        <ScanField formLabel="Find a variant" onFound={setFound} />
      </Card>
      {found !== null && <LookupCard found={found} onClose={() => setFound(null)} />}
      {saved !== null && (
        <FormAlert tone="success" className="mb-4">
          {saved}
        </FormAlert>
      )}
      <form
        role="search"
        onSubmit={submitSearch}
        className="mb-4 flex flex-wrap items-end gap-3"
        aria-label="Filter stock"
      >
        <FilterLabel label="Search">
          <input
            type="search"
            value={search}
            maxLength={100}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Product, variant, SKU or barcode"
            className={filterInputClass}
          />
        </FilterLabel>
        {categories.allowed && (
          <FilterLabel label="Category">
            <select
              value={query.categoryId ?? ''}
              onChange={(event) => update({ categoryId: event.target.value })}
              className={filterInputClass}
            >
              <option value="">All</option>
              {(categories.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </FilterLabel>
        )}
        {brands.allowed && (
          <FilterLabel label="Brand">
            <select
              value={query.brandId ?? ''}
              onChange={(event) => update({ brandId: event.target.value })}
              className={filterInputClass}
            >
              <option value="">All</option>
              {(brands.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </FilterLabel>
        )}
        {!lowStock && (
          <FilterLabel label="Stock">
            <select
              value={query.stock ?? ''}
              onChange={(event) => update({ stock: event.target.value })}
              className={filterInputClass}
            >
              <option value="">All</option>
              {STOCK_FILTERS.map((s) => (
                <option key={s} value={s}>
                  {STOCK_FILTER_LABELS[s]}
                </option>
              ))}
            </select>
          </FilterLabel>
        )}
        <FilterLabel label="Sort">
          <select
            value={query.sort ?? 'sku'}
            onChange={(event) =>
              update({ sort: event.target.value === 'sku' ? '' : event.target.value })
            }
            className={filterInputClass}
          >
            {INVENTORY_SORTS.map((s) => (
              <option key={s} value={s}>
                {INVENTORY_SORT_LABELS[s]}
              </option>
            ))}
          </select>
        </FilterLabel>
        <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          Search
        </button>
        {filtered && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </form>
      {lowStock && (
        <p className="mb-4 text-sm text-ink-600">
          Variants whose available stock is at or below their low-stock level, out of stock
          included.
        </p>
      )}
      {stock.isPending ? (
        <Skeleton className="h-64" />
      ) : stock.isError ? (
        <ErrorState error={stock.error} onRetry={() => void stock.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          title={
            filtered
              ? 'No variants match these filters'
              : lowStock
                ? 'Nothing is low on stock'
                : 'No variants yet'
          }
        >
          {filtered ? 'Try another search or clear the filters.' : null}
        </EmptyState>
      ) : (
        <>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-600" aria-live="polite">
              {countText(stock.data.meta?.totalItems ?? items.length)}
            </p>
            {canMove && selected.size > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm">{selected.size} selected</span>
                <Button
                  size="sm"
                  onClick={() => void navigate(`/inventory/movements/new?sku=${selectedSkus}`)}
                >
                  Record movement for selected
                </Button>
              </div>
            )}
          </div>
          <TableWrap label={lowStock ? 'Low stock variants' : 'Stock levels'}>
            <thead>
              <tr>
                {canMove && (
                  <th className={th}>
                    <input
                      type="checkbox"
                      aria-label="Select all on this page"
                      checked={allSelected}
                      onChange={toggleAll}
                      className="h-5 w-5 accent-wine-700"
                    />
                  </th>
                )}
                <th className={th}>Variant</th>
                <th className={th}>SKU</th>
                <th className={th}>On hand</th>
                <th className={th}>Reserved</th>
                <th className={th}>Available</th>
                <th className={th}>Low-stock level</th>
                <th className={th}>Status</th>
                {showValue && <th className={th}>Stock value</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.variantId}>
                  {canMove && (
                    <td className={td}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${item.sku}`}
                        checked={selected.has(item.variantId)}
                        onChange={() => toggle(item)}
                        className="h-5 w-5 accent-wine-700"
                      />
                    </td>
                  )}
                  <td className={td}>
                    <Link to={historyPath(item)} className="font-semibold text-wine-800">
                      {item.productName}
                    </Link>
                    <div className="text-ink-600">
                      {item.variantName}
                      {item.status !== 'ACTIVE' ? ' · Inactive' : ''}
                    </div>
                  </td>
                  <td className={td}>
                    <span className="break-all">{item.sku}</span>
                  </td>
                  <td className={td}>{item.onHand}</td>
                  <td className={td}>{item.reserved}</td>
                  <td className={td}>
                    <span className="font-semibold">{item.available}</span>
                  </td>
                  <td className={td}>
                    <div className="flex flex-wrap items-center gap-2">
                      {thresholdText(item)}
                      {canUpdate && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Change low-stock level for ${item.sku}`}
                          onClick={() => {
                            setSaved(null);
                            setEditing(item);
                          }}
                        >
                          Change
                        </Button>
                      )}
                    </div>
                  </td>
                  <td className={td}>
                    <StockBadge stock={item} />
                  </td>
                  {showValue && (
                    <td className={td}>
                      {item.stockValue != null ? formatINR(item.stockValue) : 'No cost price'}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination
            page={query.page ?? 1}
            totalPages={stock.data.meta?.totalPages ?? 1}
            hrefFor={hrefFor}
            onNavigate={() => setSelected(new Map())}
          />
        </>
      )}
      {editing !== null && (
        <ThresholdDialog
          variantId={editing.variantId}
          sku={editing.sku}
          stock={editing}
          onSaved={(result) => {
            void queryClient.invalidateQueries({ queryKey: inventoryKeys.all() });
            setSaved(
              result.lowStockThreshold === null
                ? `${result.sku} now uses the store default (${result.effectiveThreshold}).`
                : `Low-stock level of ${result.sku} is now ${result.lowStockThreshold}.`,
            );
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
