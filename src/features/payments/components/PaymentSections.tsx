import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Card, TableWrap, td, th } from '@/components/admin/Layout';
import { FormAlert } from '@/components/feedback/FormAlert';
import { ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS, type OrderStatus } from '@/features/orders';
import { formatDateTime } from '@/lib/dates';
import { formatINR, toPaise } from '@/lib/money';

import { differs } from '../format';
import { TXN_TYPE_LABELS, words } from '../labels';
import type { PaymentDetail } from '../types';
import { Facts } from './PaymentBits';

const when = (iso: string | null) => (iso === null ? '—' : formatDateTime(iso));
const orderStatus = (status: string) => ORDER_STATUS_LABELS[status as OrderStatus] ?? words(status);

/** Gateway references are long: they wrap instead of widening the card. */
const Ref = ({ value }: { value: string | null }) =>
  value === null ? <>—</> : <span className="break-all font-mono text-[13px]">{value}</span>;

export function PaymentSummaryCard({ payment }: { payment: PaymentDetail }) {
  const rows: [string, ReactNode][] = [
    ['Order', <Link to={`/orders/${payment.orderId}`}>{payment.orderNumber}</Link>],
    ['Order status', orderStatus(payment.orderStatus)],
    ['Attempt', String(payment.attemptNo)],
    ['Method', PAYMENT_METHOD_LABELS[payment.method]],
    [
      'Amount',
      `${formatINR(payment.amount)}${payment.currency !== 'INR' ? ` ${payment.currency}` : ''}`,
    ],
    ['Refunded', formatINR(payment.refundedAmount)],
    ['Gateway', payment.provider ?? '—'],
    ['Gateway order ID', <Ref value={payment.providerOrderId} />],
    ['Gateway payment ID', <Ref value={payment.providerPaymentId} />],
    ['Paid with', payment.instrumentType !== null ? words(payment.instrumentType) : '—'],
  ];
  if (payment.failureCode !== null || payment.failureReason !== null) {
    rows.push([
      'Failure',
      [payment.failureCode, payment.failureReason].filter((v) => v !== null).join(' · '),
    ]);
  }
  rows.push(['Started', when(payment.createdAt)], ['Paid', when(payment.capturedAt)]);
  if (payment.failedAt !== null) rows.push(['Failed', when(payment.failedAt)]);
  if (payment.expiresAt !== null && payment.status === 'PENDING') {
    rows.push(['Expires', when(payment.expiresAt)]);
  }
  rows.push(['Last change', when(payment.updatedAt)]);
  return (
    <Card title="Payment">
      <Facts rows={rows} />
    </Card>
  );
}

const SETTLED = new Set(['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED']);

/**
 * The reconciliation view the API allows today (FR-PAY-004): the paid amount against the order
 * total. There is no re-sync or reconcile action in the API (ADMIN_SITEMAP marks it PROPOSED).
 */
export function ReconciliationCard({ payment }: { payment: PaymentDetail }) {
  const settled = SETTLED.has(payment.status);
  const mismatch = settled && differs(payment.amount, payment.orderGrandTotal);
  const refunded = toPaise(payment.refundedAmount) ?? 0;
  return (
    <Card title="Check">
      <Facts
        rows={[
          ['Order total', formatINR(payment.orderGrandTotal)],
          ['This payment', formatINR(payment.amount)],
          ['Refunded', formatINR(payment.refundedAmount)],
        ]}
      />
      {!settled ? (
        <p className="mt-4 text-sm text-ink-600">Nothing to check until the payment is captured.</p>
      ) : mismatch ? (
        <FormAlert tone="error" className="mt-4">
          The paid amount differs from the order total. Check this payment with the payment gateway
          before refunding or shipping.
        </FormAlert>
      ) : (
        <p className="mt-4 text-sm text-ink-600">
          The paid amount matches the order total
          {refunded > 0 ? '; refunds are listed under Refunds.' : '.'}
        </p>
      )}
    </Card>
  );
}

/** Every gateway interaction, oldest first; payloads are never returned by the API. */
export function TransactionsCard({ payment }: { payment: PaymentDetail }) {
  return (
    <Card title="Transactions">
      {payment.transactions.length === 0 ? (
        <p className="text-sm text-ink-600">No gateway activity recorded.</p>
      ) : (
        <TableWrap label="Payment transactions">
          <thead>
            <tr>
              <th className={th}>When</th>
              <th className={th}>Type</th>
              <th className={th}>Gateway status</th>
              <th className={th}>Amount</th>
              <th className={th}>Reference</th>
              <th className={th}>Signature</th>
            </tr>
          </thead>
          <tbody>
            {payment.transactions.map((t) => (
              <tr key={t.id}>
                <td className={td}>{formatDateTime(t.createdAt)}</td>
                <td className={td}>
                  {TXN_TYPE_LABELS[t.type] ?? words(t.type)}
                  {t.errorCode !== null && (
                    <div className="text-danger-600">Error {t.errorCode}</div>
                  )}
                </td>
                <td className={td}>{t.status ?? '—'}</td>
                <td className={td}>{t.amount !== null ? formatINR(t.amount) : '—'}</td>
                <td className={td}>
                  <Ref value={t.providerRef} />
                  {t.providerEventId !== null && (
                    <div className="text-ink-600">
                      Event <Ref value={t.providerEventId} />
                    </div>
                  )}
                </td>
                <td className={td}>{t.signatureVerified ? 'Verified' : '—'}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </Card>
  );
}
