import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';

import { PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PaymentStatusBadge,
} from '@/features/orders';
import {
  DATE_INPUT,
  listPayments,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  paymentKeys,
  pick,
  type PaymentListItem,
  type PaymentListQuery,
} from '@/features/payments';
import { STALE } from '@/lib/apiClient';
import { formatDateTime } from '@/lib/dates';
import { formatINR, toPaise } from '@/lib/money';

import { countText, nextParams, pageHref } from './listParams';
import { inputClass, ListFilters, MoneyTabs } from './shared';

const FILTER_KEYS = ['q', 'status', 'method', 'from', 'to'];

function readQuery(params: URLSearchParams): PaymentListQuery {
  const q = params.get('q')?.trim() ?? '';
  const status = pick(PAYMENT_STATUSES, params.get('status'));
  const method = pick(PAYMENT_METHODS, params.get('method'));
  const from = params.get('from')?.trim() ?? '';
  const to = params.get('to')?.trim() ?? '';
  const validFrom = DATE_INPUT.test(from);
  const validTo = DATE_INPUT.test(to);
  // The API refuses `from` after `to` (422); such an address keeps only `from`.
  const keepTo = validTo && (!validFrom || from <= to);
  return {
    page: Math.max(1, Number(params.get('page')) || 1),
    ...(q !== '' ? { q: q.slice(0, 100) } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(method !== undefined ? { method } : {}),
    ...(validFrom ? { from } : {}),
    ...(keepTo ? { to } : {}),
  };
}

const refunded = (p: PaymentListItem) => (toPaise(p.refundedAmount) ?? 0) > 0;

function PaymentCard({ payment }: { payment: PaymentListItem }) {
  return (
    <li className="border border-line-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to={`/payments/${payment.id}`} className="font-semibold text-wine-800">
          {payment.orderNumber} · attempt {payment.attemptNo}
        </Link>
        <PaymentStatusBadge status={payment.status} />
      </div>
      <div className="mt-1 text-sm">
        {formatINR(payment.amount)} · {PAYMENT_METHOD_LABELS[payment.method]}
        {refunded(payment) && ` · refunded ${formatINR(payment.refundedAmount)}`}
      </div>
      <div className="mt-1 text-sm text-ink-600">{formatDateTime(payment.createdAt)}</div>
    </li>
  );
}

/** `/payments` — every payment attempt, newest first (ADMIN_SITEMAP.md A-08). Read only. */
export function PaymentListPage() {
  const [params, setParams] = useSearchParams();
  const query = readQuery(params);

  const payments = useQuery({
    queryKey: paymentKeys.paymentList(query),
    queryFn: ({ signal }) => listPayments(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  const update = (changes: Record<string, string>) => setParams(nextParams(params, changes));
  const filtered = FILTER_KEYS.some((key) => params.get(key));

  return (
    <>
      <PageHeader title="Payments" />
      <MoneyTabs />
      <ListFilters
        idPrefix="payments-filter"
        label="Filter payments"
        placeholder="Order no. or exact gateway ID"
        initial={{ q: query.q ?? '', from: query.from ?? '', to: query.to ?? '' }}
        filtered={filtered}
        onApply={(values) => update(values)}
        onClear={() => setParams(new URLSearchParams())}
      >
        <label className="flex flex-col gap-1 text-sm">
          Status
          <select
            value={query.status ?? ''}
            onChange={(event) => update({ status: event.target.value })}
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
            value={query.method ?? ''}
            onChange={(event) => update({ method: event.target.value })}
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
      </ListFilters>

      {payments.isPending ? (
        <Skeleton className="h-64" />
      ) : payments.isError ? (
        <ErrorState error={payments.error} onRetry={() => void payments.refetch()} />
      ) : payments.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No payments match these filters' : 'No payments yet'}>
          {filtered ? 'Try another search or clear the filters.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {countText(
              payments.data.meta?.totalItems ?? payments.data.items.length,
              'payment',
              'payments',
            )}
          </p>
          <ul aria-label="Payments list" className="space-y-3 md:hidden">
            {payments.data.items.map((payment) => (
              <PaymentCard key={payment.id} payment={payment} />
            ))}
          </ul>
          <div className="hidden md:block">
            <TableWrap label="Payments">
              <thead>
                <tr>
                  <th className={th}>Payment</th>
                  <th className={th}>Order</th>
                  <th className={th}>Amount</th>
                  <th className={th}>Method</th>
                  <th className={th}>Gateway</th>
                  <th className={th}>Started</th>
                  <th className={th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {payments.data.items.map((payment) => (
                  <tr key={payment.id}>
                    <td className={td}>
                      <Link
                        to={`/payments/${payment.id}`}
                        className="font-semibold text-wine-800"
                        aria-label={`Payment ${payment.orderNumber} attempt ${payment.attemptNo}`}
                      >
                        Attempt {payment.attemptNo}
                      </Link>
                    </td>
                    <td className={td}>
                      <Link to={`/orders/${payment.orderId}`}>{payment.orderNumber}</Link>
                    </td>
                    <td className={td}>
                      {formatINR(payment.amount)}
                      {refunded(payment) && (
                        <div className="text-ink-600">
                          Refunded {formatINR(payment.refundedAmount)}
                        </div>
                      )}
                    </td>
                    <td className={td}>{PAYMENT_METHOD_LABELS[payment.method]}</td>
                    <td className={td}>
                      {payment.provider ?? '—'}
                      {payment.providerPaymentId !== null && (
                        <div className="break-all font-mono text-[13px] text-ink-600">
                          {payment.providerPaymentId}
                        </div>
                      )}
                    </td>
                    <td className={td}>
                      {formatDateTime(payment.createdAt)}
                      {payment.capturedAt !== null && (
                        <div className="text-ink-600">
                          Paid {formatDateTime(payment.capturedAt)}
                        </div>
                      )}
                    </td>
                    <td className={td}>
                      <PaymentStatusBadge status={payment.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
          <Pagination
            page={query.page}
            totalPages={payments.data.meta?.totalPages ?? 1}
            hrefFor={(n) => pageHref('/payments', params, n)}
          />
        </>
      )}
    </>
  );
}
