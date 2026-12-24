import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Card, TableWrap, td, th } from '@/components/admin/Layout';
import { Badge } from '@/components/ui/Badge';
import { OrderStatusBadge, PaymentStatusBadge } from '@/features/orders';
import { formatDate, formatDateTime } from '@/lib/dates';
import { formatINR } from '@/lib/money';
import { usePermission } from '@/lib/permissions';

import { addressLines } from '../format';
import { CATEGORY_LABELS, CHANNEL_LABELS } from '../labels';
import type { CustomerDetail, CustomerRecentOrder } from '../types';
import { Facts } from './CustomerBits';

const when = (iso: string | null, format = formatDateTime) => (iso === null ? '—' : format(iso));

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-ink-600">{children}</p>
);

const verified = (yes: boolean) => (
  <Badge tone={yes ? 'ok' : 'muted'} className="ml-2">
    {yes ? 'Verified' : 'Not verified'}
  </Badge>
);

/** Who the customer is: contact details as the API sends them, and account dates. */
export function ProfileCard({ customer: c }: { customer: CustomerDetail }) {
  return (
    <Card title="Profile">
      <Facts
        rows={[
          ['Name', c.name],
          [
            'Email',
            <>
              <span className="break-all">{c.email}</span>
              {verified(c.emailVerified)}
            </>,
          ],
          [
            'Phone',
            c.phone === null ? (
              '—'
            ) : (
              <>
                {c.phone}
                {verified(c.phoneVerified)}
              </>
            ),
          ],
          ['Registered', formatDateTime(c.createdAt)],
          ['Last sign-in', when(c.lastLoginAt)],
          ['Reviews', String(c.reviewCount)],
        ]}
      />
    </Card>
  );
}

function OrderLink({ order, canOpen }: { order: CustomerRecentOrder; canOpen: boolean }) {
  return canOpen ? (
    <Link to={`/orders/${order.id}`} className="font-semibold text-wine-800">
      {order.orderNumber}
    </Link>
  ) : (
    <span className="font-semibold">{order.orderNumber}</span>
  );
}

const items = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

/** Totals over counted orders, and the 10 latest orders of any status. */
export function OrdersCard({ customer: c }: { customer: CustomerDetail }) {
  const canOpen = usePermission('orders.view');
  const s = c.orderSummary;
  return (
    <Card
      title="Orders"
      actions={
        canOpen && s.recentOrders.length > 0 ? (
          <Link to={`/orders?q=${encodeURIComponent(c.email)}`} className="text-sm">
            Search all orders by this email
          </Link>
        ) : undefined
      }
    >
      <Facts
        rows={[
          ['Orders', String(s.orderCount)],
          ['Total spent', formatINR(s.totalSpent)],
          ['Last order', when(s.lastOrderAt)],
        ]}
      />
      <p className="mt-2 text-[13px] text-ink-600">
        Totals leave out unpaid, failed, cancelled and returned orders.
      </p>
      <h3 className="mb-2 mt-5 font-semibold">Latest orders</h3>
      {s.recentOrders.length === 0 ? (
        <Empty>No orders yet.</Empty>
      ) : (
        <>
          <ul aria-label="Latest orders list" className="space-y-3 md:hidden">
            {s.recentOrders.map((o) => (
              <li key={o.id} className="border border-line-200 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <OrderLink order={o} canOpen={canOpen} />
                  <OrderStatusBadge status={o.status} />
                </div>
                <div className="mt-1 text-ink-600">
                  {formatINR(o.grandTotal)} · {items(o.itemCount)} · {formatDate(o.placedAt)}
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
            <TableWrap label="Latest orders">
              <thead>
                <tr>
                  <th className={th}>Order</th>
                  <th className={th}>Placed</th>
                  <th className={th}>Total</th>
                  <th className={th}>Payment</th>
                  <th className={th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {s.recentOrders.map((o) => (
                  <tr key={o.id}>
                    <td className={td}>
                      <OrderLink order={o} canOpen={canOpen} />
                      <div className="text-ink-600">{items(o.itemCount)}</div>
                    </td>
                    <td className={td}>{formatDateTime(o.placedAt)}</td>
                    <td className={td}>{formatINR(o.grandTotal)}</td>
                    <td className={td}>
                      <PaymentStatusBadge status={o.paymentStatus} />
                    </td>
                    <td className={td}>
                      <OrderStatusBadge status={o.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
        </>
      )}
    </Card>
  );
}

/** Saved addresses, the default first (read-only: staff cannot edit them). */
export function AddressesCard({ customer: c }: { customer: CustomerDetail }) {
  return (
    <Card title="Addresses">
      {c.addresses.length === 0 ? (
        <Empty>No saved addresses.</Empty>
      ) : (
        <ul className="space-y-4">
          {c.addresses.map((a) => (
            <li key={a.id} className="text-sm">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className="font-semibold">{a.label ?? 'Address'}</span>
                {a.isDefault && <Badge tone="info">Default</Badge>}
              </div>
              <address className="not-italic">
                {addressLines(a).map((line, index) => (
                  <div key={index} className="break-words">
                    {line}
                  </div>
                ))}
              </address>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Notification choices and recorded consents (read-only; the customer changes them). */
export function PreferencesCard({ customer: c }: { customer: CustomerDetail }) {
  return (
    <Card title="Notifications and consent">
      <h3 className="mb-2 font-semibold">Choices</h3>
      {c.notificationPreferences.length === 0 ? (
        <Empty>No choices saved. The defaults apply.</Empty>
      ) : (
        <ul className="space-y-1 text-sm">
          {c.notificationPreferences.map((p) => (
            <li key={`${p.channel}-${p.category}`}>
              {CHANNEL_LABELS[p.channel]} · {CATEGORY_LABELS[p.category]}:{' '}
              {p.isOptedIn
                ? 'opted in'
                : `opted out${p.optedOutAt !== null ? ` on ${formatDate(p.optedOutAt)}` : ''}`}
            </li>
          ))}
        </ul>
      )}
      <h3 className="mb-2 mt-5 font-semibold">Consent given</h3>
      {c.consents.length === 0 ? (
        <Empty>No consent recorded.</Empty>
      ) : (
        <ul className="space-y-2 text-sm">
          {c.consents.map((p) => (
            <li key={`${p.channel}-${p.category}`}>
              {CHANNEL_LABELS[p.channel]} · {CATEGORY_LABELS[p.category]}
              <div className="text-ink-600">
                {[
                  p.consentedAt !== null ? formatDateTime(p.consentedAt) : null,
                  p.source !== null ? `from ${p.source}` : null,
                  p.textVersion !== null ? `text ${p.textVersion}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
