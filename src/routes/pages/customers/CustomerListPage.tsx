import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';

import { PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Badge } from '@/components/ui/Badge';
import { buttonClasses } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  COUNT_INPUT,
  CUSTOMER_SORT_LABELS,
  CUSTOMER_SORTS,
  CUSTOMER_STATUS_LABELS,
  CUSTOMER_STATUSES,
  customerKeys,
  CustomerStatusBadge,
  DATE_INPUT,
  listCustomers,
  MAX_MIN_ORDERS,
  type CustomerListItem,
  type CustomerListQuery,
} from '@/features/customers';
import { STALE } from '@/lib/apiClient';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/dates';
import { formatINR } from '@/lib/money';

const FILTER_KEYS = ['q', 'status', 'from', 'to', 'minOrders'];
const TEXT_KEYS = ['q', 'from', 'to', 'minOrders'] as const;
type TextKey = (typeof TEXT_KEYS)[number];
type Draft = Record<TextKey, string>;

const inputClass =
  'h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

const countText = (n: number) => `${n} ${n === 1 ? 'customer' : 'customers'}`;
const ordersText = (n: number) => `${n} ${n === 1 ? 'order' : 'orders'}`;

const pick = <T extends string>(list: readonly T[], value: string | null): T | undefined =>
  list.find((item) => item === value);

const validCount = (value: string): boolean =>
  COUNT_INPUT.test(value) && Number(value) <= MAX_MIN_ORDERS;

/** Only values the API accepts go into the query; anything else in the address is ignored. */
function readQuery(params: URLSearchParams): CustomerListQuery {
  const q = params.get('q')?.trim() ?? '';
  const status = pick(CUSTOMER_STATUSES, params.get('status'));
  const sort = pick(CUSTOMER_SORTS, params.get('sort'));
  const date = (key: 'from' | 'to') => {
    const value = params.get(key)?.trim() ?? '';
    return DATE_INPUT.test(value) ? { [key]: value } : {};
  };
  const minOrders = params.get('minOrders')?.trim() ?? '';
  return {
    page: Math.max(1, Number(params.get('page')) || 1),
    ...(q !== '' ? { q: q.slice(0, 100) } : {}),
    ...(status !== undefined ? { status } : {}),
    ...date('from'),
    ...date('to'),
    ...(validCount(minOrders) && Number(minOrders) > 0
      ? { minOrders: String(Number(minOrders)) }
      : {}),
    ...(sort !== undefined && sort !== '-createdAt' ? { sort } : {}),
  };
}

const draftOf = (query: CustomerListQuery): Draft => ({
  q: query.q ?? '',
  from: query.from ?? '',
  to: query.to ?? '',
  minOrders: query.minOrders ?? '',
});

/** One customer as a card, for narrow screens. */
function CustomerCard({ customer: c, state }: { customer: CustomerListItem; state: object }) {
  return (
    <li className="border border-line-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to={`/customers/${c.id}`} state={state} className="font-semibold text-wine-800">
          {c.name}
        </Link>
        <CustomerStatusBadge status={c.status} />
      </div>
      <div className="mt-1 break-all text-sm">{c.email}</div>
      <div className="mt-1 text-sm text-ink-600">
        {ordersText(c.orderCount)} · {formatINR(c.totalSpent)} · since {formatDate(c.createdAt)}
      </div>
    </li>
  );
}

/** `/customers` — 25 a page; search, filters, sort and page live in the address (A-11). */
export function CustomerListPage() {
  const [params, setParams] = useSearchParams();
  const query = readQuery(params);
  const [draft, setDraft] = useState<Draft>(() => draftOf(query));
  const [draftErrors, setDraftErrors] = useState<Partial<Record<TextKey, string>>>({});

  const customers = useQuery({
    queryKey: customerKeys.list(query),
    queryFn: ({ signal }) => listCustomers(query, signal),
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
    if (values.minOrders !== '' && !validCount(values.minOrders)) {
      errors.minOrders = 'Enter a whole number such as 2.';
    }
    if (values.from !== '' && values.to !== '' && values.from > values.to) {
      errors.to = 'The end date is before the start date.';
    }
    setDraftErrors(errors);
    if (Object.keys(errors).length > 0) return;
    update({ ...values, minOrders: values.minOrders === '0' ? '' : values.minOrders });
  };
  const clearFilters = () => {
    setDraft(draftOf({ page: 1 }));
    setDraftErrors({});
    setParams(new URLSearchParams());
  };
  const hrefFor = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('page');
    else next.set('page', String(n));
    const text = next.toString();
    return text === '' ? '/customers' : `/customers?${text}`;
  };
  const filtered = FILTER_KEYS.some((key) => params.get(key));
  const linkState = { listSearch: params.toString() };

  const textField = (key: TextKey, label: string, props: object = {}, width = '') => {
    const error = draftErrors[key];
    const errorId = `customers-filter-${key}-error`;
    return (
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor={`customers-filter-${key}`}>{label}</label>
        <input
          id={`customers-filter-${key}`}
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
      <PageHeader title="Customers" />
      <form
        role="search"
        onSubmit={submitFilters}
        noValidate
        className="mb-4 flex flex-wrap items-start gap-3"
        aria-label="Filter customers"
      >
        {textField(
          'q',
          'Search',
          { type: 'search', maxLength: 100, placeholder: 'Name, email or phone' },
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
            {CUSTOMER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {CUSTOMER_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        {textField('from', 'Registered from', { type: 'date' })}
        {textField('to', 'Registered to', { type: 'date' })}
        {textField('minOrders', 'At least (orders)', { inputMode: 'numeric' }, 'w-32')}
        <label className="flex flex-col gap-1 text-sm">
          Sort
          <select
            value={query.sort ?? '-createdAt'}
            onChange={(event) =>
              update({ sort: event.target.value === '-createdAt' ? '' : event.target.value })
            }
            className={inputClass}
          >
            {CUSTOMER_SORTS.map((s) => (
              <option key={s} value={s}>
                {CUSTOMER_SORT_LABELS[s]}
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

      {customers.isPending ? (
        <Skeleton className="h-64" />
      ) : customers.isError ? (
        <ErrorState error={customers.error} onRetry={() => void customers.refetch()} />
      ) : customers.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No customers match these filters' : 'No customers yet'}>
          {filtered ? 'Try another search or clear the filters.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {countText(customers.data.meta?.totalItems ?? customers.data.items.length)}
          </p>
          <ul aria-label="Customers list" className="space-y-3 md:hidden">
            {customers.data.items.map((c) => (
              <CustomerCard key={c.id} customer={c} state={linkState} />
            ))}
          </ul>
          <div className="hidden md:block">
            <TableWrap label="Customers">
              <thead>
                <tr>
                  <th className={th}>Customer</th>
                  <th className={th}>Phone</th>
                  <th className={th}>Status</th>
                  <th className={th}>Orders</th>
                  <th className={th}>Total spent</th>
                  <th className={th}>Last order</th>
                  <th className={th}>Registered</th>
                </tr>
              </thead>
              <tbody>
                {customers.data.items.map((c) => (
                  <tr key={c.id}>
                    <td className={td}>
                      <Link
                        to={`/customers/${c.id}`}
                        state={linkState}
                        className="font-semibold text-wine-800"
                      >
                        {c.name}
                      </Link>
                      <div className="break-all text-ink-600">{c.email}</div>
                    </td>
                    <td className={td}>{c.phone ?? '—'}</td>
                    <td className={td}>
                      <div className="flex flex-wrap gap-1">
                        <CustomerStatusBadge status={c.status} />
                        {!c.emailVerified && c.status !== 'PENDING_VERIFICATION' && (
                          <Badge tone="muted">Email not verified</Badge>
                        )}
                      </div>
                    </td>
                    <td className={td}>{c.orderCount}</td>
                    <td className={td}>{formatINR(c.totalSpent)}</td>
                    <td className={td}>
                      {c.lastOrderAt === null ? '—' : formatDate(c.lastOrderAt)}
                    </td>
                    <td className={td}>{formatDate(c.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
          <Pagination
            page={query.page}
            totalPages={customers.data.meta?.totalPages ?? 1}
            hrefFor={hrefFor}
          />
        </>
      )}
    </>
  );
}
