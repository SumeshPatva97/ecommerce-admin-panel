import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';

import { PageHeader } from '@/components/admin/Layout';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  AddressesCard,
  CustomerCard,
  DatesCard,
  InvoicesCard,
  ItemsCard,
  NotesCard,
  OrderActionBar,
  OrderStatusBadge,
  PaymentsCard,
  PaymentStatusBadge,
  RefundsCard,
  ShipmentsCard,
  TimelineCard,
  TotalsCard,
  useDocumentDownload,
  useOrder,
  type OrderNotice,
} from '@/features/orders';
import { refundableLeft } from '@/features/payments';
import { canShipOrder } from '@/features/shipments';
import { isNotFound } from '@/lib/apiClient';
import { usePermission } from '@/lib/permissions';

import { NotFoundPage } from '../ErrorPages';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `/orders/:orderId` — the order with its next valid actions (ADMIN_SITEMAP.md A-06). */
export function OrderDetailPage() {
  const { orderId = '' } = useParams();
  if (!UUID.test(orderId)) return <NotFoundPage />;
  return <OrderDetail orderId={orderId} />;
}

function OrderDetail({ orderId }: { orderId: string }) {
  const location = useLocation();
  const listSearch = (location.state as { listSearch?: string } | null)?.listSearch ?? '';
  const canSeeAudit = usePermission('audit_logs.view');
  const canCreateShipment = usePermission('shipping.create');
  const canCreateRefund = usePermission('refunds.create');
  const order = useOrder(orderId);
  const documents = useDocumentDownload(orderId);
  const [notice, setNotice] = useState<OrderNotice>(null);

  if (order.isPending) return <Skeleton className="h-96" />;
  if (order.isError) {
    if (isNotFound(order.error)) return <NotFoundPage />;
    return <ErrorState error={order.error} onRetry={() => void order.refetch()} />;
  }
  const o = order.data;
  const invoice = [...o.invoices].reverse().find((i) => i.type === 'TAX_INVOICE');

  return (
    <>
      <PageHeader
        title={o.orderNumber}
        back={{ to: listSearch === '' ? '/orders' : `/orders?${listSearch}`, label: 'Orders' }}
        status={
          <>
            <OrderStatusBadge status={o.status} />
            <PaymentStatusBadge status={o.paymentStatus} />
          </>
        }
        actions={
          invoice !== undefined ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={documents.busy !== null}
              onClick={() => void documents.download(invoice)}
            >
              {documents.busy === invoice.id ? 'Downloading…' : 'Download invoice'}
            </Button>
          ) : undefined
        }
      >
        <p className="mt-2 text-sm text-ink-600">
          {o.customer.name} · {o.items.length} {o.items.length === 1 ? 'item' : 'items'}
          {canSeeAudit && (
            <>
              {' · '}
              <Link
                to={`/audit-logs?entityType=${encodeURIComponent(o.auditTrail.entityType)}&entityId=${o.auditTrail.entityId}`}
              >
                Audit trail
              </Link>
            </>
          )}
        </p>
      </PageHeader>
      {notice !== null && (
        <FormAlert tone={notice.tone} className="mb-6">
          {notice.text}
        </FormAlert>
      )}
      {o.status === 'CANCELLATION_REQUESTED' && (
        <FormAlert tone="info" className="mb-6">
          The customer asked to cancel this order. Approve or reject the request.
        </FormAlert>
      )}
      <OrderActionBar order={o} onNotice={setNotice} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <ItemsCard order={o} />
          <TotalsCard order={o} />
          <TimelineCard order={o} />
          <NotesCard order={o} />
        </div>
        <div className="space-y-6">
          <CustomerCard order={o} />
          <AddressesCard order={o} />
          <DatesCard order={o} />
          <PaymentsCard order={o} />
          <ShipmentsCard
            order={o}
            action={
              canCreateShipment && canShipOrder(o) ? (
                <Link to={`/shipments/new?orderId=${o.id}`} className="text-sm font-medium">
                  Create shipment
                </Link>
              ) : undefined
            }
          />
          <RefundsCard
            order={o}
            action={
              canCreateRefund && (refundableLeft(o) ?? 0) > 0 ? (
                <Link to={`/refunds/new?orderId=${o.id}`} className="text-sm font-medium">
                  Create refund
                </Link>
              ) : undefined
            }
          />
          <InvoicesCard
            order={o}
            busy={documents.busy}
            problem={documents.problem}
            onDownload={(i) => void documents.download(i)}
          />
        </div>
      </div>
    </>
  );
}
