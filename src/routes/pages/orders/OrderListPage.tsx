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
  DATE_INPUT,
  listOrders,
  MONEY_INPUT,
  ORDER_SORTS,
  ORDER_STATUS_LABELS,
  ORDER_STATUSES,
  ORDER_VIEWS,
  orderKeys,
  OrderStatusBadge,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUSES,
  PaymentStatusBadge,
  SORT_LABELS,
  type OrderListItem,
  type OrderListQuery,
} from '@/features/orders';
import { STALE } from '@/lib/apiClient';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/dates';
import { formatINR } from '@/lib/money';

const FILTER_KEYS = [
  'q',
  'status',
  'paymentStatus',
  'paymentMethod',
  'from',
  'to',
  'minTotal',
  'maxTotal',
];
const TEXT_KEYS = ['q', 'from', 'to', 'minTotal', 'maxTotal'] as const;
type TextKey = (typeof TEXT_KEYS)[number];
type Draft = Record<TextKey, string>;

const inputClass =
  'h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

const countText = (n: number) => `${n} ${n === 1 ? 'order' : 'orders'}`;

const pick = <T extends string>(list: readonly T[], value: string | null): T | undefined =>
  list.find((item) => item === value);

/** Known statuses from a comma list, in a stable order; '' when none is known. */
function readStatuses(value: string | null): string {
  const wanted = new Set((value ?? '').split(',').map((s) => s.trim()));
  return ORDER_STATUSES.filter((s) => wanted.has(s)).join(',');
}

/** Only values the API accepts go into the query; anything else in the address is ignored. */
function readQuery(params: URLSearchParams): OrderListQuery {
  const q = params.get('q')?.trim() ?? '';
  const status = readStatuses(params.get('status'));
  const paymentStatus = pick(PAYMENT_STATUSES, params.get('paymentStatus'));
  const paymentMethod = pick(PAYMENT_METHODS, params.get('paymentMethod'));
  const sort = pick(ORDER_SORTS, params.get('sort'));
  const valid = (key: string, pattern: RegExp) => {
    const value = params.get(key)?.trim() ?? '';
    return pattern.test(value) ? { [key]: value } : {};
  };
  return {
    page: Math.max(1, Number(params.get('page')) || 1),
    ...(q !== '' ? { q: q.slice(0, 100) } : {}),
    ...(status !== '' ? { status } : {}),
    ...(paymentStatus !== undefined ? { paymentStatus } : {}),
    ...(paymentMethod !== undefined ? { paymentMethod } : {}),
    ...valid('from', DATE_INPUT),
    ...valid('to', DATE_INPUT),
    ...valid('minTotal', MONEY_INPUT),
    ...valid('maxTotal', MONEY_INPUT),
    ...(sort !== undefined && sort !== '-placedAt' ? { sort } : {}),
  };
}

const draftOf = (query: OrderListQuery): Draft => ({
  q: query.q ?? '',
  from: query.from ?? '',
  to: query.to ?? '',
  minTotal: query.minTotal ?? '',
  maxTotal: query.maxTotal ?? '',
});

/** One order as a card, for narrow screens (ADMIN_SITEMAP.md §8: "Orders list as cards"). */
function OrderCard({ order, state }: { order: OrderListItem; state: object }) {
  return (
    <li className="border border-line-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to={`/orders/${order.id}`} state={state} className="font-semibold text-wine-800">
          {order.orderNumber}
        </Link>
        <OrderStatusBadge status={order.status} />
      </div>
      <div className="mt-1 text-sm">{order.customer.name}</div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-600">
        {formatINR(order.grandTotal)} · {formatDateTime(order.placedAt)}
      </div>
    </li>
  );
}

/** `/orders` — 25 a page; quick views, search, filters, sort and page live in the address. */
export function OrderListPage() {
  const [params, setParams] = useSearchParams();
  const query = readQuery(params);
  const [draft, setDraft] = useState<Draft>(() => draftOf(query));
  const [draftErrors, setDraftErrors] = useState<Partial<Record<TextKey, string>>>({});

  const orders = useQuery({
    queryKey: orderKeys.list(query),
    queryFn: ({ signal }) => listOrders(query, signal),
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
  const submitFilters = (event: FormEvent) => {
    event.preventDefault();
    const values = Object.fromEntries(TEXT_KEYS.map((key) => [key, draft[key].trim()])) as Draft;
    const errors: Partial<Record<TextKey, string>> = {};
    for (const key of ['minTotal', 'maxTotal'] as const) {
      if (values[key] !== '' && !MONEY_INPUT.test(values[key])) {
        errors[key] = 'Enter an amount such as 500 or 499.50.';
      }
    }
    if (values.from !== '' && values.to !== '' && values.from > values.to) {
      errors.to = 'The end date is before the start date.';
    }
    setDraftErrors(errors);
    if (Object.keys(errors).length > 0) return;
    update(values);
  };
  const clearFilters = () => {
    setDraft(draftOf({ page: 1 }));
    setDraftErrors({});
    setParams(new URLSearchParams());
  };
  const viewHref = (status: string) => {
    const next = new URLSearchParams(params);
    if (status === '') next.delete('status');
    else next.set('status', status);
    next.delete('page');
    const text = next.toString();
    return text === '' ? '/orders' : `/orders?${text}`;
  };
  const hrefFor = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('page');
    else next.set('page', String(n));
    const text = next.toString();
    return text === '' ? '/orders' : `/orders?${text}`;
  };
  const filtered = FILTER_KEYS.some((key) => params.get(key));
  const linkState = { listSearch: params.toString() };
  const several = query.status?.includes(',') === true;

  const textField = (key: TextKey, label: string, props: object = {}, width = '') => {
    const error = draftErrors[key];
    const errorId = `orders-filter-${key}-error`;
    return (
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor={`orders-filter-${key}`}>{label}</label>
        <input
          id={`orders-filter-${key}`}
          value={draft[key]}
          onChange={(event) => setDraft((d) => ({ ...d, [key]: event.target.value }))}
          aria-invalid={error !== undefined ? true : undefined}
          aria-describedby={error !== undefined ? errorId : undefined}
          {...props}
          className={cn(inputClass, width, error !== undefined && 'border-danger-600')}
        />
        {error !== undefined && (
          <p id={errorId} className="max-w-48 text-[13px] text-danger-600">
            {error}
          </p>
        )}
      </div>
    );
  };

  return (
    <>
      <PageHeader title="Orders" />
      <nav aria-label="Order views" className="mb-4 overflow-x-auto border-b border-line-200">
        <ul className="flex gap-1">
          {ORDER_VIEWS.map((view) => {
            const active = (query.status ?? '') === view.status;
            return (
              <li key={view.id}>
                <Link
                  to={viewHref(view.status)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    '-mb-px inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-4 text-sm no-underline',
                    active
                      ? 'border-wine-700 font-semibold text-wine-800'
                      : 'border-transparent text-ink-600 hover:text-ink-900',
                  )}
                >
                  {view.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <form
        role="search"
        onSubmit={submitFilters}
        noValidate
        className="mb-4 flex flex-wrap items-start gap-3"
        aria-label="Filter orders"
      >
        {textField(
          'q',
          'Search',
          {
            type: 'search',
            maxLength: 100,
            placeholder: 'Order no., email, phone, AWB or SKU',
          },
          'w-72 max-w-full',
        )}
        <label className="flex flex-col gap-1 text-sm">
          Status
          <select
            value={query.status ?? ''}
            onChange={(event) => update({ status: event.target.value })}
            className={inputClass}
          >
            <option value="">All</option>
            {several && <option value={query.status}>Several statuses</option>}
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {ORDER_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Payment
          <select
            value={query.paymentStatus ?? ''}
            onChange={(event) => update({ paymentStatus: event.target.value })}
            className={inputClass}
          >
            <option value="">All</option>
            {PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PAYMENT_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Method
          <select
            value={query.paymentMethod ?? ''}
            onChange={(event) => update({ paymentMethod: event.target.value })}
            className={inputClass}
          >
            <option value="">All</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </label>
        {textField('from', 'Placed from', { type: 'date' })}
        {textField('to', 'Placed to', { type: 'date' })}
        {textField('minTotal', 'Total from (₹)', { inputMode: 'decimal' }, 'w-32')}
        {textField('maxTotal', 'Total to (₹)', { inputMode: 'decimal' }, 'w-32')}
        <label className="flex flex-col gap-1 text-sm">
          Sort
          <select
            value={query.sort ?? '-placedAt'}
            onChange={(event) =>
              update({ sort: event.target.value === '-placedAt' ? '' : event.target.value })
            }
            className={inputClass}
          >
            {ORDER_SORTS.map((s) => (
              <option key={s} value={s}>
                {SORT_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-3 self-end">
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
        </div>
      </form>

      {orders.isPending ? (
        <Skeleton className="h-64" />
      ) : orders.isError ? (
        <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
      ) : orders.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No orders match these filters' : 'No orders yet'}>
          {filtered ? 'Try another search or clear the filters.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {countText(orders.data.meta?.totalItems ?? orders.data.items.length)}
          </p>
          <ul aria-label="Orders list" className="space-y-3 md:hidden">
            {orders.data.items.map((order) => (
              <OrderCard key={order.id} order={order} state={linkState} />
            ))}
          </ul>
          <div className="hidden md:block">
            <TableWrap label="Orders">
              <thead>
                <tr>
                  <th className={th}>Order</th>
                  <th className={th}>Placed</th>
                  <th className={th}>Customer</th>
                  <th className={th}>Ship to</th>
                  <th className={th}>Total</th>
                  <th className={th}>Payment</th>
                  <th className={th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.data.items.map((order) => (
                  <tr key={order.id}>
                    <td className={td}>
                      <Link
                        to={`/orders/${order.id}`}
                        state={linkState}
                        className="font-semibold text-wine-800"
                      >
                        {order.orderNumber}
                      </Link>
                      <div className="text-ink-600">
                        {order.itemCount} {order.itemCount === 1 ? 'item' : 'items'}
                      </div>
                    </td>
                    <td className={td}>{formatDateTime(order.placedAt)}</td>
                    <td className={td}>
                      {order.customer.name}
                      <div className="break-all text-ink-600">{order.customer.email}</div>
                    </td>
                    <td className={td}>
                      {[order.shippingCity, order.shippingStateCode].filter(Boolean).join(', ') ||
                        '—'}
                    </td>
                    <td className={td}>{formatINR(order.grandTotal)}</td>
                    <td className={td}>
                      <PaymentStatusBadge status={order.paymentStatus} />
                      <div className="text-ink-600">
                        {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                      </div>
                    </td>
                    <td className={td}>
                      <OrderStatusBadge status={order.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
          <Pagination
            page={query.page}
            totalPages={orders.data.meta?.totalPages ?? 1}
            hrefFor={hrefFor}
          />
        </>
      )}
    </>
  );
}
