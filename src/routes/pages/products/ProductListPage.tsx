import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';

import { PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { buttonClasses } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  filterInputClass,
  listProducts,
  priceRangeText,
  PRODUCT_STATUS_LABELS,
  PRODUCT_STATUSES,
  PRODUCT_TYPE_LABELS,
  PRODUCT_TYPES,
  productKeys,
  ProductStatusBadge,
  PRODUCT_SORTS,
  SORT_LABELS,
  STOCK_FILTERS,
  STOCK_LABELS,
  useBrandOptions,
  useCategoryOptions,
  type ProductListQuery,
} from '@/features/products';
import { LargerScreenNotice } from '@/features/staff';
import { STALE } from '@/lib/apiClient';
import { formatDateTime } from '@/lib/dates';
import { usePermission } from '@/lib/permissions';

const FILTER_KEYS = ['q', 'status', 'productType', 'categoryId', 'brandId', 'stock', 'sort'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const countText = (n: number) => `${n} ${n === 1 ? 'product' : 'products'}`;

const pick = <T extends string>(list: readonly T[], value: string | null): T | undefined =>
  list.find((item) => item === value);

/** Only values the API accepts go into the query; anything else in the address is ignored. */
function readQuery(params: URLSearchParams): ProductListQuery {
  const q = params.get('q')?.trim() ?? '';
  const status = pick(PRODUCT_STATUSES, params.get('status'));
  const productType = pick(PRODUCT_TYPES, params.get('productType'));
  const stock = pick(STOCK_FILTERS, params.get('stock'));
  const sort = pick(PRODUCT_SORTS, params.get('sort'));
  const categoryId = params.get('categoryId') ?? '';
  const brandId = params.get('brandId') ?? '';
  return {
    page: Math.max(1, Number(params.get('page')) || 1),
    ...(q !== '' ? { q: q.slice(0, 100) } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(productType !== undefined ? { productType } : {}),
    ...(UUID.test(categoryId) ? { categoryId } : {}),
    ...(UUID.test(brandId) ? { brandId } : {}),
    ...(stock !== undefined ? { stock } : {}),
    ...(sort !== undefined && sort !== '-createdAt' ? { sort } : {}),
  };
}

/** `/products` — 30 a page; search, filters, sort and page live in the address. */
export function ProductListPage() {
  const [params, setParams] = useSearchParams();
  const canCreate = usePermission('products.create');
  const query = readQuery(params);
  const [search, setSearch] = useState(query.q ?? '');
  const categories = useCategoryOptions();
  const brands = useBrandOptions();

  const products = useQuery({
    queryKey: productKeys.list(query),
    queryFn: ({ signal }) => listProducts(query, signal),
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
    setParams(next);
  };
  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    update({ q: search.trim() });
  };
  const clearFilters = () => {
    setSearch('');
    setParams(new URLSearchParams());
  };
  const hrefFor = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('page');
    else next.set('page', String(n));
    const text = next.toString();
    return text === '' ? '/products' : `/products?${text}`;
  };
  const filtered = FILTER_KEYS.some((key) => key !== 'sort' && params.get(key));

  return (
    <>
      <PageHeader
        title="Products"
        actions={
          canCreate ? (
            <Link to="/products/new" className={buttonClasses({ size: 'sm' })}>
              New product
            </Link>
          ) : undefined
        }
      />
      <LargerScreenNotice />
      <form
        role="search"
        onSubmit={submitSearch}
        className="mb-4 flex flex-wrap items-end gap-3"
        aria-label="Filter products"
      >
        <label className="flex flex-col gap-1 text-sm">
          Search
          <input
            type="search"
            value={search}
            maxLength={100}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Name, SKU or barcode"
            className={filterInputClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Status
          <select
            value={query.status ?? ''}
            onChange={(event) => update({ status: event.target.value })}
            className={filterInputClass}
          >
            <option value="">All</option>
            {PRODUCT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PRODUCT_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Type
          <select
            value={query.productType ?? ''}
            onChange={(event) => update({ productType: event.target.value })}
            className={filterInputClass}
          >
            <option value="">All</option>
            {PRODUCT_TYPES.map((t) => (
              <option key={t} value={t}>
                {PRODUCT_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        {categories.allowed && (
          <label className="flex flex-col gap-1 text-sm">
            Category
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
          </label>
        )}
        {brands.allowed && (
          <label className="flex flex-col gap-1 text-sm">
            Brand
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
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm">
          Stock
          <select
            value={query.stock ?? ''}
            onChange={(event) => update({ stock: event.target.value })}
            className={filterInputClass}
          >
            <option value="">All</option>
            {STOCK_FILTERS.map((s) => (
              <option key={s} value={s}>
                {STOCK_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Sort
          <select
            value={query.sort ?? '-createdAt'}
            onChange={(event) =>
              update({ sort: event.target.value === '-createdAt' ? '' : event.target.value })
            }
            className={filterInputClass}
          >
            {PRODUCT_SORTS.map((s) => (
              <option key={s} value={s}>
                {SORT_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          Search
        </button>
        {filtered && (
          <button
            type="button"
            onClick={clearFilters}
            className={buttonClasses({ variant: 'ghost', size: 'sm' })}
          >
            Clear filters
          </button>
        )}
      </form>

      {products.isPending ? (
        <Skeleton className="h-64" />
      ) : products.isError ? (
        <ErrorState error={products.error} onRetry={() => void products.refetch()} />
      ) : products.data.items.length === 0 ? (
        <EmptyState
          title={filtered ? 'No products match these filters' : 'No products yet'}
          action={
            !filtered && canCreate ? (
              <Link to="/products/new" className={buttonClasses({ size: 'sm' })}>
                New product
              </Link>
            ) : undefined
          }
        >
          {filtered ? 'Try another search or clear the filters.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {countText(products.data.meta?.totalItems ?? products.data.items.length)}
          </p>
          <TableWrap label="Products">
            <thead>
              <tr>
                <th className={th}>
                  <span className="sr-only">Image</span>
                </th>
                <th className={th}>Product</th>
                <th className={th}>Category</th>
                <th className={th}>Price</th>
                <th className={th}>Available</th>
                <th className={th}>Status</th>
                <th className={th}>Updated</th>
              </tr>
            </thead>
            <tbody>
              {products.data.items.map((product) => (
                <tr key={product.id}>
                  <td className={`${td} w-16`}>
                    {product.primaryImageUrl !== null ? (
                      <img
                        src={product.primaryImageUrl}
                        alt=""
                        width={48}
                        height={48}
                        loading="lazy"
                        className="h-12 w-12 border border-line-200 object-cover"
                      />
                    ) : (
                      <span className="block h-12 w-12 border border-dashed border-line-400" />
                    )}
                  </td>
                  <td className={td}>
                    <Link to={`/products/${product.id}`} className="font-semibold text-wine-800">
                      {product.name}
                    </Link>
                    <div className="text-ink-600">
                      {PRODUCT_TYPE_LABELS[product.productType]}
                      {product.productType === 'VARIABLE' &&
                        ` · ${product.variantCount} ${product.variantCount === 1 ? 'variant' : 'variants'}`}
                    </div>
                  </td>
                  <td className={td}>
                    {product.category.name}
                    {product.brand !== null && (
                      <div className="text-ink-600">{product.brand.name}</div>
                    )}
                  </td>
                  <td className={td}>{priceRangeText(product.priceRange)}</td>
                  <td className={td}>
                    {product.totalAvailable > 0 ? product.totalAvailable : 'Out of stock'}
                  </td>
                  <td className={td}>
                    <ProductStatusBadge status={product.status} />
                  </td>
                  <td className={td}>{formatDateTime(product.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination
            page={query.page}
            totalPages={products.data.meta?.totalPages ?? 1}
            hrefFor={hrefFor}
          />
        </>
      )}
    </>
  );
}
