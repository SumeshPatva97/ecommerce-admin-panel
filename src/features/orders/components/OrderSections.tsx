import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Card, TableWrap, td, th } from '@/components/admin/Layout';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { formatDateTime } from '@/lib/dates';
import type { FormProblem } from '@/lib/forms';
import { formatINR, isDiscounted } from '@/lib/money';
import { usePermission } from '@/lib/permissions';
import type { Money } from '@/types/api';

import { addressLines, nonZero, signedMoney } from '../format';
import {
  ACTOR_LABELS,
  INVOICE_TYPE_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  words,
} from '../labels';
import type { AdminOrder, OrderInvoice } from '../types';
import { PaymentStatusBadge } from './OrderBits';

const money = (value: Money) => signedMoney(value, formatINR);
const when = (iso: string | null) => (iso === null ? '—' : formatDateTime(iso));

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-ink-600">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-ink-600">{children}</p>
);

/** Items as the order kept them (snapshot), with quantities shipped / cancelled / refunded. */
export function ItemsCard({ order }: { order: AdminOrder }) {
  return (
    <Card title="Items">
      <TableWrap label="Order items">
        <thead>
          <tr>
            <th className={th}>Item</th>
            <th className={th}>Qty</th>
            <th className={th}>Unit price</th>
            <th className={th}>Tax</th>
            <th className={th}>Line total</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((line) => {
            const after = [
              line.quantityShipped > 0 ? `${line.quantityShipped} shipped` : null,
              line.quantityCancelled > 0 ? `${line.quantityCancelled} cancelled` : null,
              line.quantityRefunded > 0 ? `${line.quantityRefunded} refunded` : null,
            ].filter(Boolean);
            return (
              <tr key={line.id}>
                <td className={td}>
                  <div className="flex gap-3">
                    {line.imageUrl !== null ? (
                      <img
                        src={line.imageUrl}
                        alt=""
                        width={48}
                        height={48}
                        loading="lazy"
                        className="h-12 w-12 shrink-0 border border-line-200 object-cover"
                      />
                    ) : (
                      <span className="block h-12 w-12 shrink-0 border border-dashed border-line-400" />
                    )}
                    <div>
                      <div className="font-semibold">{line.productName}</div>
                      {line.variantName !== null && (
                        <div className="text-ink-600">{line.variantName}</div>
                      )}
                      <div className="text-ink-600">
                        SKU {line.sku}
                        {line.hsnCode !== null && ` · HSN ${line.hsnCode}`}
                      </div>
                    </div>
                  </div>
                </td>
                <td className={td}>
                  {line.quantity}
                  {after.length > 0 && <div className="text-ink-600">{after.join(', ')}</div>}
                </td>
                <td className={td}>
                  {formatINR(line.unitPrice)}
                  {isDiscounted(line.unitPrice, line.mrp) && (
                    <div className="text-ink-600">
                      MRP <s>{formatINR(line.mrp)}</s>
                    </div>
                  )}
                  {nonZero(line.couponDiscount) && (
                    <div className="text-ink-600">Coupon −{formatINR(line.couponDiscount)}</div>
                  )}
                </td>
                <td className={td}>
                  {line.tax.ratePercent}%
                  <div className="text-ink-600">{formatINR(line.tax.taxAmount)}</div>
                </td>
                <td className={td}>{formatINR(line.lineTotal)}</td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>
    </Card>
  );
}

export function TotalsCard({ order }: { order: AdminOrder }) {
  const t = order.totals;
  const rows: [string, Money, boolean][] = [
    ['Subtotal', t.subtotal, true],
    ['Item discounts', t.itemDiscountTotal, false],
    [
      order.couponCode !== null ? `Coupon (${order.couponCode})` : 'Coupon',
      t.couponDiscountTotal,
      false,
    ],
    ['Shipping', t.shippingCharge, true],
    ['Shipping discount', t.shippingDiscount, false],
    ['Cash on delivery fee', t.codCharge, false],
    ['Taxable value', t.taxableTotal, true],
    ['CGST', t.cgstTotal, false],
    ['SGST', t.sgstTotal, false],
    ['UTGST', t.utgstTotal, false],
    ['IGST', t.igstTotal, false],
    ['Total tax', t.taxTotal, true],
    ['Round-off', t.roundOff, false],
  ];
  const isDiscount = (label: string) => /discount|coupon/i.test(label);
  return (
    <Card title="Totals">
      <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-sm">
        {rows
          .filter(([, value, always]) => always || nonZero(value))
          .map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-ink-600">{label}</dt>
              <dd className="text-right">
                {isDiscount(label) ? `−${formatINR(value)}` : money(value)}
              </dd>
            </div>
          ))}
        <div className="contents text-base font-semibold">
          <dt className="border-t border-line-200 pt-2">Grand total</dt>
          <dd className="border-t border-line-200 pt-2 text-right">{formatINR(t.grandTotal)}</dd>
        </div>
        {nonZero(t.refundedTotal) && (
          <div className="contents">
            <dt className="text-ink-600">Refunded</dt>
            <dd className="text-right">{formatINR(t.refundedTotal)}</dd>
          </div>
        )}
      </dl>
      <p className="mt-3 text-[13px] text-ink-600">
        {t.pricesIncludeTax ? 'Prices include GST.' : 'GST is added to the prices.'}
      </p>
    </Card>
  );
}

export function CustomerCard({ order }: { order: AdminOrder }) {
  const c = order.customer;
  const canSeeCustomers = usePermission('customers.view');
  return (
    <Card title="Customer">
      <Facts
        rows={[
          [
            'Name',
            canSeeCustomers ? (
              <Link to={`/customers/${c.id}`} className="underline underline-offset-2">
                {c.name}
              </Link>
            ) : (
              c.name
            ),
          ],
          ['Email', c.email],
          ['Phone', c.phone ?? '—'],
          ...(order.buyerGstin !== null
            ? ([
                ['GSTIN', order.buyerGstin],
                ['Legal name', order.buyerLegalName ?? '—'],
              ] as [string, ReactNode][])
            : []),
          [
            'Supply',
            order.supplyType === null
              ? '—'
              : `${order.supplyType === 'INTRA_STATE' ? 'Within the state' : 'Between states'}${
                  order.placeOfSupplyStateCode !== null
                    ? ` · place of supply ${order.placeOfSupplyStateCode}`
                    : ''
                }`,
          ],
        ]}
      />
      {order.customerNote !== null && (
        <div className="mt-4 text-sm">
          <h3 className="mb-1 font-semibold">Note from the customer</h3>
          <p className="whitespace-pre-line break-words">{order.customerNote}</p>
        </div>
      )}
    </Card>
  );
}

export function AddressesCard({ order }: { order: AdminOrder }) {
  const blocks: [string, string[]][] = [
    ['Ship to', addressLines(order.shippingAddress)],
    ['Bill to', addressLines(order.billingAddress)],
  ];
  return (
    <Card title="Addresses">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        {blocks.map(([label, lines]) => (
          <div key={label} className="text-sm">
            <h3 className="mb-1 font-semibold">{label}</h3>
            {lines.length === 0 ? (
              <p className="text-ink-600">Not given.</p>
            ) : (
              <address className="not-italic">
                {lines.map((line, index) => (
                  <div key={index} className="break-words">
                    {line}
                  </div>
                ))}
              </address>
            )}
          </div>
        ))}
      </div>
      {order.shippingMethod !== null && (
        <p className="mt-4 text-sm text-ink-600">Delivery: {order.shippingMethod}</p>
      )}
    </Card>
  );
}

export function PaymentsCard({ order }: { order: AdminOrder }) {
  const canSeePayments = usePermission('payments.view');
  return (
    <Card title="Payments">
      <p className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        {PAYMENT_METHOD_LABELS[order.paymentMethod]}
        <PaymentStatusBadge status={order.paymentStatus} />
      </p>
      {order.payments.length === 0 ? (
        <Empty>No payment attempts yet.</Empty>
      ) : (
        <ul className="space-y-3 text-sm">
          {order.payments.map((p) => (
            <li key={p.id} className="border-t border-line-200 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                {canSeePayments ? (
                  <Link
                    to={`/payments/${p.id}`}
                    className="font-semibold underline underline-offset-2"
                  >
                    Attempt {p.attemptNo}
                  </Link>
                ) : (
                  <span className="font-semibold">Attempt {p.attemptNo}</span>
                )}
                <PaymentStatusBadge status={p.status} />
              </div>
              <div className="text-ink-600">
                {formatINR(p.amount)} · {PAYMENT_METHOD_LABELS[p.method]}
                {p.provider !== null && ` · ${p.provider}`}
              </div>
              {nonZero(p.amountRefunded) && (
                <div className="text-ink-600">Refunded {formatINR(p.amountRefunded)}</div>
              )}
              {p.providerPaymentId !== null && (
                <div className="break-all text-ink-600">Reference {p.providerPaymentId}</div>
              )}
              <div className="text-ink-600">
                {p.capturedAt !== null
                  ? `Paid ${formatDateTime(p.capturedAt)}`
                  : p.failedAt !== null
                    ? `Failed ${formatDateTime(p.failedAt)}`
                    : `Started ${formatDateTime(p.createdAt)}`}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** `action`: e.g. a "Create shipment" link, given by the page (it knows the shipments feature). */
export function ShipmentsCard({ order, action }: { order: AdminOrder; action?: ReactNode }) {
  const canSeeShipments = usePermission('shipping.view');
  return (
    <Card title="Shipments" actions={action}>
      {order.shipments.length === 0 ? (
        <Empty>No shipment yet.</Empty>
      ) : (
        <ul className="space-y-3 text-sm">
          {order.shipments.map((s) => (
            <li key={s.id} className="border-t border-line-200 pt-3 first:border-t-0 first:pt-0">
              <div className="font-semibold">
                {canSeeShipments ? (
                  <Link to={`/shipments/${s.id}`} className="underline underline-offset-2">
                    {s.shipmentNumber}
                  </Link>
                ) : (
                  s.shipmentNumber
                )}{' '}
                · {words(s.status)}
              </div>
              <div className="text-ink-600">
                {s.courier ?? 'Courier not set'}
                {s.awb !== null ? ` · AWB ${s.awb}` : ' · no AWB yet'}
              </div>
              {s.trackingUrl !== null && (
                <a href={s.trackingUrl} target="_blank" rel="noreferrer noopener">
                  Track {s.shipmentNumber}
                </a>
              )}
              {(s.shippedAt !== null || s.deliveredAt !== null) && (
                <div className="text-ink-600">
                  {s.shippedAt !== null && `Shipped ${formatDateTime(s.shippedAt)}`}
                  {s.shippedAt !== null && s.deliveredAt !== null && ' · '}
                  {s.deliveredAt !== null && `Delivered ${formatDateTime(s.deliveredAt)}`}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** `action`: e.g. a "Create refund" link, given by the page (it knows the payments feature). */
export function RefundsCard({ order, action }: { order: AdminOrder; action?: ReactNode }) {
  const canSeeRefunds = usePermission('refunds.view');
  return (
    <Card title="Refunds" actions={action}>
      {order.refunds.length === 0 ? (
        <Empty>No refunds.</Empty>
      ) : (
        <ul className="space-y-2 text-sm">
          {order.refunds.map((r) => (
            <li key={r.id}>
              {canSeeRefunds ? (
                <Link
                  to={`/refunds/${r.id}`}
                  className="font-semibold underline underline-offset-2"
                >
                  {r.refundNumber}
                </Link>
              ) : (
                <span className="font-semibold">{r.refundNumber}</span>
              )}{' '}
              · {formatINR(r.amount)} · {words(r.status)}
              <div className="text-ink-600">
                {words(r.method)} · {formatDateTime(r.createdAt)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Tax invoices and credit notes; each downloads as the API's PDF. */
export function InvoicesCard({
  order,
  busy,
  problem,
  onDownload,
}: {
  order: AdminOrder;
  busy: string | null;
  problem: FormProblem | null;
  onDownload: (invoice: OrderInvoice) => void;
}) {
  return (
    <Card title="Invoices">
      <FormAlert problem={problem} className="mb-3" />
      {order.invoices.length === 0 ? (
        <Empty>The tax invoice is issued when the order ships.</Empty>
      ) : (
        <ul className="space-y-3 text-sm">
          {order.invoices.map((invoice) => (
            <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold">{invoice.invoiceNumber}</div>
                <div className="text-ink-600">
                  {INVOICE_TYPE_LABELS[invoice.type]} · {formatDateTime(invoice.issuedAt)}
                </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy !== null}
                aria-label={`Download ${invoice.invoiceNumber}`}
                onClick={() => onDownload(invoice)}
              >
                {busy === invoice.id ? 'Downloading…' : 'Download PDF'}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function DatesCard({ order }: { order: AdminOrder }) {
  const rows: [string, ReactNode][] = [
    ['Placed', when(order.placedAt)],
    ['Confirmed', when(order.confirmedAt)],
    ['Shipped', when(order.shippedAt)],
    ['Delivered', when(order.deliveredAt)],
  ];
  if (order.cancellationRequestedAt !== null) {
    rows.push(['Cancellation asked', when(order.cancellationRequestedAt)]);
  }
  if (order.cancelledAt !== null) rows.push(['Cancelled', when(order.cancelledAt)]);
  if (order.cancellationReason !== null) rows.push(['Reason', order.cancellationReason]);
  return (
    <Card title="Dates">
      <Facts rows={rows} />
    </Card>
  );
}

/** Every status change with who made it; the newest first. */
export function TimelineCard({ order }: { order: AdminOrder }) {
  const entries = [...order.statusHistory].reverse();
  return (
    <Card title="Timeline">
      {entries.length === 0 ? (
        <Empty>No status changes yet.</Empty>
      ) : (
        <ol className="space-y-3 text-sm">
          {entries.map((entry) => (
            <li key={entry.id} className="border-l-2 border-line-200 pl-3">
              <div className="font-semibold">
                {entry.toStatus !== null ? ORDER_STATUS_LABELS[entry.toStatus] : 'Status change'}
                {entry.fromStatus !== null && (
                  <span className="font-normal text-ink-600">
                    {' '}
                    (from {ORDER_STATUS_LABELS[entry.fromStatus]})
                  </span>
                )}
              </div>
              <div className="text-ink-600">
                {formatDateTime(entry.at)} · {ACTOR_LABELS[entry.actor.type]}
                {!entry.isCustomerVisible && ' · not shown to the customer'}
              </div>
              {entry.note !== null && (
                <p className="mt-1 whitespace-pre-line break-words">{entry.note}</p>
              )}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
