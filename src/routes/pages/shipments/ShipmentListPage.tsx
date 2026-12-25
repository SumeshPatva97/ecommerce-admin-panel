import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';

import { PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { buttonClasses } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { DATE_INPUT } from '@/features/orders';
import {
  listShipments,
  SHIPMENT_STATUS_LABELS,
  SHIPMENT_STATUSES,
  shipmentKeys,
  ShipmentStatusBadge,
  type ShipmentListItem,
  type ShipmentListQuery,
} from '@/features/shipments';
import { STALE } from '@/lib/apiClient';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/dates';

import { ShipmentTabs } from './ShipmentTabs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILTER_KEYS = ['q', 'status', 'courier', 'from', 'to', 'orderId'];
const TEXT_KEYS = ['q', 'courier', 'from', 'to'] as const;
type TextKey = (typeof TEXT_KEYS)[number];
type Draft = Record<TextKey, string>;

const inputClass =
  'h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

const countText = (n: number) => `${n} ${n === 1 ? 'shipment' : 'shipments'}`;

/** Only values the API accepts go into the query (`ShipmentListQuery`); the rest is ignored. */
function readQuery(params: URLSearchParams): ShipmentListQuery {
  const text = (key: string, min: number, max: number) => {
    const value = params.get(key)?.trim() ?? '';
    return value.length >= min ? { [key]: value.slice(0, max) } : {};
  };
  const date = (key: string) => {
    const value = params.get(key)?.trim() ?? '';
    return DATE_INPUT.test(value) ? { [key]: value } : {};
  };
  const status = SHIPMENT_STATUSES.find((s) => s === params.get('status'));
  const orderId = params.get('orderId') ?? '';
  return {
    page: Math.max(1, Number(params.get('page')) || 1),
    ...text('q', 2, 100),
    ...(status !== undefined ? { status } : {}),
    ...text('courier', 1, 30),
    ...(UUID.test(orderId) ? { orderId } : {}),
    ...date('from'),
    ...date('to'),
  };
}

const draftOf = (query: ShipmentListQuery): Draft => ({
  q: query.q ?? '',
  courier: query.courier ?? '',
  from: query.from ?? '',
  to: query.to ?? '',
});

function CourierCell({ s }: { s: ShipmentListItem }) {
  return (
    <>
      {s.courier ?? 'Courier not set'}
      <div className="break-all text-ink-600">
        {s.awb !== null ? `AWB ${s.awb}` : 'No AWB yet'}
        {s.trackingUrl !== null && (
          <>
            {' · '}
            <a
              href={s.trackingUrl}
              target="_blank"
              rel="noreferrer noopener"
              aria-label={`Track ${s.shipmentNumber}`}
            >
              Track
            </a>
          </>
        )}
      </div>
    </>
  );
}

/** One shipment as a card, for narrow screens. */
function ShipmentCard({ s, state }: { s: ShipmentListItem; state: object }) {
  return (
    <li className="border border-line-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to={`/shipments/${s.id}`} state={state} className="font-semibold text-wine-800">
          {s.shipmentNumber}
        </Link>
        <ShipmentStatusBadge status={s.status} />
      </div>
      <div className="mt-1 text-sm">
        Order <Link to={`/orders/${s.order.id}`}>{s.order.orderNumber}</Link> · {s.itemCount}{' '}
        {s.itemCount === 1 ? 'item' : 'items'}
      </div>
      <div className="mt-1 text-sm">
        <CourierCell s={s} />
      </div>
      <div className="mt-1 text-sm text-ink-600">Created {formatDateTime(s.createdAt)}</div>
    </li>
  );
}

/** `/shipments` — 25 a page; search, filters and page live in the address (ADMIN_SITEMAP A-09). */
export function ShipmentListPage() {
  const [params, setParams] = useSearchParams();
  const query = readQuery(params);
  const [draft, setDraft] = useState<Draft>(() => draftOf(query));
  const [draftErrors, setDraftErrors] = useState<Partial<Record<TextKey, string>>>({});

  const shipments = useQuery({
    queryKey: shipmentKeys.list(query),
    queryFn: ({ signal }) => listShipments(query, signal),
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
    if (values.q.length === 1) errors.q = 'Type at least 2 characters.';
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
  const hrefFor = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('page');
    else next.set('page', String(n));
    const text = next.toString();
    return text === '' ? '/shipments' : `/shipments?${text}`;
  };
  const filtered = FILTER_KEYS.some((key) => params.get(key));
  const linkState = { listSearch: params.toString() };

  const textField = (key: TextKey, label: string, props: object = {}, width = '') => {
    const error = draftErrors[key];
    const errorId = `shipments-filter-${key}-error`;
    return (
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor={`shipments-filter-${key}`}>{label}</label>
        <input
          id={`shipments-filter-${key}`}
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
      <PageHeader title="Shipments" />
      <ShipmentTabs />
      {query.orderId !== undefined && (
        <FormAlert tone="info" className="mb-4">
          Showing the shipments of one order.{' '}
          <Link to={`/orders/${query.orderId}`}>Open the order</Link> ·{' '}
          <button type="button" className="underline" onClick={() => update({ orderId: '' })}>
            Show all shipments
          </button>
        </FormAlert>
      )}
      <form
        role="search"
        onSubmit={submitFilters}
        noValidate
        className="mb-4 flex flex-wrap items-start gap-3"
        aria-label="Filter shipments"
      >
        {textField(
          'q',
          'Search',
          { type: 'search', maxLength: 100, placeholder: 'AWB, shipment or order no.' },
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
            {SHIPMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {SHIPMENT_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        {textField('courier', 'Courier', { maxLength: 30 }, 'w-40')}
        {textField('from', 'Created from', { type: 'date' })}
        {textField('to', 'Created to', { type: 'date' })}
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

      {shipments.isPending ? (
        <Skeleton className="h-64" />
      ) : shipments.isError ? (
        <ErrorState error={shipments.error} onRetry={() => void shipments.refetch()} />
      ) : shipments.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No shipments match these filters' : 'No shipments yet'}>
          {filtered
            ? 'Try another search or clear the filters.'
            : 'Shipments are created from a packed order.'}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {countText(shipments.data.meta?.totalItems ?? shipments.data.items.length)}
          </p>
          <ul aria-label="Shipments list" className="space-y-3 md:hidden">
            {shipments.data.items.map((s) => (
              <ShipmentCard key={s.id} s={s} state={linkState} />
            ))}
          </ul>
          <div className="hidden md:block">
            <TableWrap label="Shipments">
              <thead>
                <tr>
                  <th className={th}>Shipment</th>
                  <th className={th}>Order</th>
                  <th className={th}>Courier</th>
                  <th className={th}>Status</th>
                  <th className={th}>Created</th>
                  <th className={th}>Shipped / delivered</th>
                </tr>
              </thead>
              <tbody>
                {shipments.data.items.map((s) => (
                  <tr key={s.id}>
                    <td className={td}>
                      <Link
                        to={`/shipments/${s.id}`}
                        state={linkState}
                        className="font-semibold text-wine-800"
                      >
                        {s.shipmentNumber}
                      </Link>
                      <div className="text-ink-600">
                        {s.itemCount} {s.itemCount === 1 ? 'item' : 'items'}
                      </div>
                    </td>
                    <td className={td}>
                      <Link to={`/orders/${s.order.id}`}>{s.order.orderNumber}</Link>
                    </td>
                    <td className={td}>
                      <CourierCell s={s} />
                    </td>
                    <td className={td}>
                      <ShipmentStatusBadge status={s.status} />
                    </td>
                    <td className={td}>{formatDateTime(s.createdAt)}</td>
                    <td className={td}>
                      {s.shippedAt !== null ? formatDateTime(s.shippedAt) : '—'}
                      {s.deliveredAt !== null && (
                        <div className="text-ink-600">
                          Delivered {formatDateTime(s.deliveredAt)}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
          <Pagination
            page={query.page}
            totalPages={shipments.data.meta?.totalPages ?? 1}
            hrefFor={hrefFor}
          />
        </>
      )}
    </>
  );
}
