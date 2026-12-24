import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Card, TableWrap, td, th } from '@/components/admin/Layout';
import { ORDER_STATUS_LABELS, words, type OrderStatus } from '@/features/orders';
import { formatDateTime } from '@/lib/dates';

import { EVENT_SOURCE_LABELS, SHIPMENT_STATUS_LABELS } from '../labels';
import type { AdminShipment } from '../types';

const when = (iso: string | null) => (iso === null ? '—' : formatDateTime(iso));

const orderStatusLabel = (status: string): string =>
  status in ORDER_STATUS_LABELS ? ORDER_STATUS_LABELS[status as OrderStatus] : words(status);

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

export function ShipmentDetailsCard({ shipment: s }: { shipment: AdminShipment }) {
  return (
    <Card title="Shipment details">
      <Facts
        rows={[
          [
            'Order',
            <>
              <Link to={`/orders/${s.order.id}`}>{s.order.orderNumber}</Link>
              <span className="text-ink-600"> · {orderStatusLabel(s.order.status)}</span>
            </>,
          ],
          ['Courier', s.courier ?? 'Not set'],
          ['AWB', s.awb ?? 'Not added yet'],
          [
            'Tracking',
            s.trackingUrl !== null ? (
              <a href={s.trackingUrl} target="_blank" rel="noreferrer noopener">
                Track {s.shipmentNumber}
              </a>
            ) : (
              '—'
            ),
          ],
          ['Booked', s.bookedVia !== null ? `Through the ${s.bookedVia} partner` : 'By hand'],
          ['Shipping method', s.shippingMethod?.name ?? '—'],
          ['Created', when(s.createdAt)],
          ['Shipped', when(s.shippedAt)],
          ['Delivered', when(s.deliveredAt)],
        ]}
      />
    </Card>
  );
}

export function ShipmentItemsCard({ shipment: s }: { shipment: AdminShipment }) {
  return (
    <Card title="Items">
      <TableWrap label="Shipment items">
        <thead>
          <tr>
            <th className={th}>Product</th>
            <th className={th}>SKU</th>
            <th className={th}>Quantity</th>
          </tr>
        </thead>
        <tbody>
          {s.items.map((item) => (
            <tr key={item.orderItemId}>
              <td className={td}>
                {item.productName}
                {item.variantName !== null && (
                  <div className="text-ink-600">{item.variantName}</div>
                )}
              </td>
              <td className={td}>{item.sku}</td>
              <td className={td}>{item.quantity}</td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </Card>
  );
}

/** Tracking events, newest first (the API sends them oldest first). */
export function TrackingCard({ shipment: s }: { shipment: AdminShipment }) {
  const events = [...s.events].reverse();
  return (
    <Card title="Tracking">
      {events.length === 0 ? (
        <p className="text-sm text-ink-600">No tracking events yet.</p>
      ) : (
        <ol aria-label="Tracking events" className="space-y-4 text-sm">
          {events.map((e) => (
            <li key={e.id} className="border-l-2 border-line-200 pl-4">
              <div className="font-semibold">{SHIPMENT_STATUS_LABELS[e.status]}</div>
              {e.description !== null && <div>{e.description}</div>}
              <div className="text-ink-600">
                {[
                  formatDateTime(e.at),
                  e.location,
                  EVENT_SOURCE_LABELS[e.source],
                  e.providerStatus !== null ? `Courier code ${e.providerStatus}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
