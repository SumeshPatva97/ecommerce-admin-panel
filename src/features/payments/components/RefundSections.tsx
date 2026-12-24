import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Card, TableWrap, td, th } from '@/components/admin/Layout';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { formatDateTime } from '@/lib/dates';
import type { FormProblem } from '@/lib/forms';
import { formatINR, toPaise } from '@/lib/money';

import {
  REFUND_METHOD_LABELS,
  REFUND_STATUS_LABELS,
  REQUESTER_LABELS,
  reasonLabel,
} from '../labels';
import { MAX_REFUND_RETRIES, type RefundDetail } from '../types';
import { Facts } from './PaymentBits';

const when = (iso: string | null | undefined) =>
  iso === null || iso === undefined ? '—' : formatDateTime(iso);

/** "Staff (you)" when the viewer is the person; ids alone mean nothing to staff. */
function who(type: string, id: string | null, viewerId: string | null): string {
  const label = REQUESTER_LABELS[type as keyof typeof REQUESTER_LABELS] ?? type;
  return id !== null && id === viewerId ? `${label} (you)` : label;
}

export function RefundSummaryCard({
  refund,
  viewerId,
  canSeePayment,
}: {
  refund: RefundDetail;
  viewerId: string | null;
  canSeePayment: boolean;
}) {
  const rows: [string, ReactNode][] = [
    ['Amount', <strong key="amount">{formatINR(refund.amount)}</strong>],
    ['Refund to', REFUND_METHOD_LABELS[refund.method]],
    ['Order', <Link to={`/orders/${refund.orderId}`}>{refund.orderNumber}</Link>],
  ];
  if (refund.paymentId !== null) {
    rows.push([
      'Payment',
      canSeePayment ? <Link to={`/payments/${refund.paymentId}`}>View payment</Link> : 'Linked',
    ]);
  }
  rows.push(
    ['Reason', reasonLabel(refund.reason.code)],
    ['Requested by', `${who(refund.requestedBy.type, refund.requestedBy.id, viewerId)}`],
    ['Requested', when(refund.createdAt)],
  );
  if (refund.approvedBy !== null) {
    rows.push([
      'Approved',
      `${when(refund.approvedBy.at)}${refund.approvedBy.id !== null ? ` · ${who('STAFF', refund.approvedBy.id, viewerId)}` : ''}`,
    ]);
  }
  if (refund.rejectedBy !== null) {
    rows.push(['Rejected', when(refund.rejectedBy.at)]);
    if (refund.rejectedBy.reason !== null) rows.push(['Why rejected', refund.rejectedBy.reason]);
  }
  if (refund.providerRefundId !== null) {
    rows.push(['Gateway refund ID', <span className="break-all">{refund.providerRefundId}</span>]);
  }
  if (refund.payoutReference !== null) rows.push(['UTR / payout ref.', refund.payoutReference]);
  if (refund.retryCount > 0 || refund.status === 'FAILED') {
    rows.push(['Retries', `${refund.retryCount} of ${MAX_REFUND_RETRIES}`]);
  }
  if (refund.failureReason !== null) rows.push(['Failure', refund.failureReason]);
  return (
    <Card title="Refund">
      <Facts rows={rows} />
      {refund.reason.text !== null && (
        <div className="mt-4 text-sm">
          <h3 className="mb-1 font-semibold">Reason given</h3>
          <p className="whitespace-pre-line break-words">{refund.reason.text}</p>
        </div>
      )}
    </Card>
  );
}

export function RefundItemsCard({ refund }: { refund: RefundDetail }) {
  const shipping = toPaise(refund.shippingRefund) ?? 0;
  return (
    <Card title="Items">
      {refund.items.length === 0 ? (
        <p className="text-sm text-ink-600">No items; this refund covers charges only.</p>
      ) : (
        <TableWrap label="Refunded items">
          <thead>
            <tr>
              <th className={th}>Item</th>
              <th className={th}>Qty</th>
              <th className={th}>Tax</th>
              <th className={th}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {refund.items.map((item) => (
              <tr key={item.orderItemId}>
                <td className={td}>
                  <div className="font-semibold">{item.productName}</div>
                  {item.variantName !== null && (
                    <div className="text-ink-600">{item.variantName}</div>
                  )}
                  <div className="text-ink-600">SKU {item.sku}</div>
                </td>
                <td className={td}>{item.quantity}</td>
                <td className={td}>{formatINR(item.taxAmount)}</td>
                <td className={td}>{formatINR(item.amount)}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-sm">
        <dt className="text-ink-600">Items</dt>
        <dd className="text-right">{formatINR(refund.itemsAmount)}</dd>
        {shipping > 0 && (
          <>
            <dt className="text-ink-600">Shipping and charges</dt>
            <dd className="text-right">{formatINR(refund.shippingRefund)}</dd>
          </>
        )}
        <dt className="text-ink-600">Taxable value (items)</dt>
        <dd className="text-right">{formatINR(refund.taxableValue)}</dd>
        <dt className="text-ink-600">GST (items)</dt>
        <dd className="text-right">{formatINR(refund.taxAmount)}</dd>
        <dt className="border-t border-line-200 pt-2 text-base font-semibold">Refund total</dt>
        <dd className="border-t border-line-200 pt-2 text-right text-base font-semibold">
          {formatINR(refund.amount)}
        </dd>
      </dl>
      {refund.restock && (
        <p className="mt-3 text-[13px] text-ink-600">
          Marked as coming back to stock. A refund does not change stock by itself.
        </p>
      )}
    </Card>
  );
}

export function RefundTimelineCard({ refund }: { refund: RefundDetail }) {
  const entries = [...refund.timeline].reverse();
  return (
    <Card title="Timeline">
      <ol className="space-y-3 text-sm">
        {entries.map((entry) => (
          <li key={`${entry.status}-${entry.at}`} className="border-l-2 border-line-200 pl-3">
            <div className="font-semibold">{REFUND_STATUS_LABELS[entry.status]}</div>
            <div className="text-ink-600">{formatDateTime(entry.at)}</div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** The credit note issued on approval when the order had a tax invoice. */
export function CreditNoteCard({
  refund,
  canDownload,
  busy,
  problem,
  onDownload,
}: {
  refund: RefundDetail;
  canDownload: boolean;
  busy: boolean;
  problem: FormProblem | null;
  onDownload: () => void;
}) {
  const note = refund.creditNote;
  return (
    <Card title="Credit note">
      <FormAlert problem={problem} className="mb-3" />
      {note === null ? (
        <p className="text-sm text-ink-600">
          {refund.status === 'REQUESTED'
            ? 'Issued on approval if the order has a tax invoice.'
            : 'None. The order had no tax invoice when the refund was approved.'}
        </p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <div>
            <div className="font-semibold">{note.number}</div>
            <div className="text-ink-600">Issued {formatDateTime(note.issuedAt)}</div>
          </div>
          {canDownload && (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              aria-label={`Download ${note.number}`}
              onClick={onDownload}
            >
              {busy ? 'Downloading…' : 'Download PDF'}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
