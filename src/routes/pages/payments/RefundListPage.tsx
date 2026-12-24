import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';

import { PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  DATE_INPUT,
  listRefunds,
  paymentKeys,
  pick,
  reasonLabel,
  REFUND_METHOD_LABELS,
  REFUND_METHODS,
  REFUND_STATUSES,
  REFUND_VIEWS,
  RefundStatusBadge,
  REQUESTER_LABELS,
  UUID,
  type RefundListItem,
  type RefundListQuery,
} from '@/features/payments';
import { STALE } from '@/lib/apiClient';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/dates';
import { formatINR } from '@/lib/money';

import { countText, nextParams, pageHref } from './listParams';
import { inputClass, ListFilters, MoneyTabs } from './shared';

const FILTER_KEYS = ['q', 'status', 'method', 'orderId', 'from', 'to'];

/** Only values the API accepts go into the query; anything else in the address is ignored. */
function readQuery(params: URLSearchParams): RefundListQuery {
  const q = params.get('q')?.trim() ?? '';
  const status = pick(REFUND_STATUSES, params.get('status'));
  const method = pick(REFUND_METHODS, params.get('method'));
  const orderId = params.get('orderId') ?? '';
  const date = (key: 'from' | 'to') => {
    const value = params.get(key)?.trim() ?? '';
    return DATE_INPUT.test(value) ? { [key]: value } : {};
  };
  return {
    page: Math.max(1, Number(params.get('page')) || 1),
    ...(q !== '' ? { q: q.slice(0, 100) } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(method !== undefined ? { method } : {}),
    ...(UUID.test(orderId) ? { orderId } : {}),
    ...date('from'),
    ...date('to'),
  };
}

function RefundCard({ refund, state }: { refund: RefundListItem; state: object }) {
  return (
    <li className="border border-line-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to={`/refunds/${refund.id}`} state={state} className="font-semibold text-wine-800">
          {refund.refundNumber}
        </Link>
        <RefundStatusBadge status={refund.status} />
      </div>
      <div className="mt-1 text-sm">
        {formatINR(refund.amount)} · {REFUND_METHOD_LABELS[refund.method]}
      </div>
      <div className="mt-1 text-sm text-ink-600">
        Order {refund.orderNumber} · {formatDateTime(refund.createdAt)}
      </div>
    </li>
  );
}

/** `/refunds` — the refund queue; views, search, filters and page live in the address. */
export function RefundListPage() {
  const [params, setParams] = useSearchParams();
  const query = readQuery(params);

  const refunds = useQuery({
    queryKey: paymentKeys.refundList(query),
    queryFn: ({ signal }) => listRefunds(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  const update = (changes: Record<string, string>) => setParams(nextParams(params, changes));
  const viewHref = (status: string) => {
    const text = nextParams(params, { status }).toString();
    return text === '' ? '/refunds' : `/refunds?${text}`;
  };
  const filtered = FILTER_KEYS.some((key) => params.get(key));
  const linkState = { listSearch: params.toString() };

  return (
    <>
      <PageHeader title="Refunds" />
      <MoneyTabs />
      <nav aria-label="Refund views" className="mb-4 overflow-x-auto border-b border-line-200">
        <ul className="flex gap-1">
          {REFUND_VIEWS.map((view) => {
            const active = (query.status ?? '') === view.status;
            return (
              <li key={view.label}>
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
      {query.orderId !== undefined && (
        <FormAlert tone="info" className="mb-4">
          Showing the refunds of one order.{' '}
          <Link to={`/orders/${query.orderId}`}>Open the order</Link>
        </FormAlert>
      )}
      <ListFilters
        idPrefix="refunds-filter"
        label="Filter refunds"
        placeholder="Refund no., order no. or gateway ID"
        initial={{ q: query.q ?? '', from: query.from ?? '', to: query.to ?? '' }}
        filtered={filtered}
        onApply={(values) => update(values)}
        onClear={() => setParams(new URLSearchParams())}
      >
        <label className="flex flex-col gap-1 text-sm">
          Method
          <select
            value={query.method ?? ''}
            onChange={(event) => update({ method: event.target.value })}
            className={inputClass}
          >
            <option value="">All</option>
            {REFUND_METHODS.map((m) => (
              <option key={m} value={m}>
                {REFUND_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </label>
      </ListFilters>

      {refunds.isPending ? (
        <Skeleton className="h-64" />
      ) : refunds.isError ? (
        <ErrorState error={refunds.error} onRetry={() => void refunds.refetch()} />
      ) : refunds.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No refunds match these filters' : 'No refunds yet'}>
          {filtered ? 'Try another search or clear the filters.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {countText(
              refunds.data.meta?.totalItems ?? refunds.data.items.length,
              'refund',
              'refunds',
            )}
          </p>
          <ul aria-label="Refunds list" className="space-y-3 md:hidden">
            {refunds.data.items.map((refund) => (
              <RefundCard key={refund.id} refund={refund} state={linkState} />
            ))}
          </ul>
          <div className="hidden md:block">
            <TableWrap label="Refunds">
              <thead>
                <tr>
                  <th className={th}>Refund</th>
                  <th className={th}>Order</th>
                  <th className={th}>Amount</th>
                  <th className={th}>Refund to</th>
                  <th className={th}>Reason</th>
                  <th className={th}>Requested</th>
                  <th className={th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {refunds.data.items.map((refund) => (
                  <tr key={refund.id}>
                    <td className={td}>
                      <Link
                        to={`/refunds/${refund.id}`}
                        state={linkState}
                        className="font-semibold text-wine-800"
                      >
                        {refund.refundNumber}
                      </Link>
                    </td>
                    <td className={td}>
                      <Link to={`/orders/${refund.orderId}`}>{refund.orderNumber}</Link>
                    </td>
                    <td className={td}>{formatINR(refund.amount)}</td>
                    <td className={td}>{REFUND_METHOD_LABELS[refund.method]}</td>
                    <td className={td}>{reasonLabel(refund.reasonCode)}</td>
                    <td className={td}>
                      {formatDateTime(refund.createdAt)}
                      <div className="text-ink-600">
                        by {REQUESTER_LABELS[refund.requestedByType].toLowerCase()}
                      </div>
                    </td>
                    <td className={td}>
                      <RefundStatusBadge status={refund.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
          <Pagination
            page={query.page}
            totalPages={refunds.data.meta?.totalPages ?? 1}
            hrefFor={(n) => pageHref('/refunds', params, n)}
          />
        </>
      )}
    </>
  );
}
