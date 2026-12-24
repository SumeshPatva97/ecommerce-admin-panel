import { useNavigate, useSearchParams } from 'react-router';

import { PageHeader } from '@/components/admin/Layout';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Skeleton } from '@/components/ui/Skeleton';
import { OrderStatusBadge, PaymentStatusBadge, useOrder } from '@/features/orders';
import { CreateRefundForm, UUID, type RefundNotice } from '@/features/payments';
import { isNotFound } from '@/lib/apiClient';
import { formatINR } from '@/lib/money';
import { usePermission } from '@/lib/permissions';

import { NotFoundPage } from '../ErrorPages';

/**
 * `/refunds/new?orderId=…` — a staff refund request for one order (ADMIN_SITEMAP.md A-06
 * "Create refund"; `refunds.create`, no re-auth). The order is read from the orders API, so the
 * page also needs `orders.view`.
 */
export function CreateRefundPage() {
  const [params] = useSearchParams();
  const orderId = params.get('orderId') ?? '';
  const canSeeOrders = usePermission('orders.view');
  if (!UUID.test(orderId)) return <NotFoundPage />;
  if (!canSeeOrders) {
    return (
      <>
        <PageHeader title="New refund" back={{ to: '/refunds', label: 'Refunds' }} />
        <FormAlert tone="info">
          Creating a refund also needs permission to view orders. Ask an administrator.
        </FormAlert>
      </>
    );
  }
  return <CreateRefund orderId={orderId} />;
}

function CreateRefund({ orderId }: { orderId: string }) {
  const navigate = useNavigate();
  const order = useOrder(orderId);

  if (order.isPending) return <Skeleton className="h-96" />;
  if (order.isError) {
    if (isNotFound(order.error)) return <NotFoundPage />;
    return <ErrorState error={order.error} onRetry={() => void order.refetch()} />;
  }
  const o = order.data;

  return (
    <>
      <PageHeader
        title={`Refund for ${o.orderNumber}`}
        back={{ to: `/orders/${o.id}`, label: o.orderNumber }}
        status={
          <>
            <OrderStatusBadge status={o.status} />
            <PaymentStatusBadge status={o.paymentStatus} />
          </>
        }
      >
        <p className="mt-2 text-sm text-ink-600">
          {o.customer.name} · total {formatINR(o.totals.grandTotal)}
          {o.refunds.length > 0 &&
            ` · ${o.refunds.length} earlier ${o.refunds.length === 1 ? 'refund' : 'refunds'}`}
        </p>
      </PageHeader>
      <CreateRefundForm
        order={o}
        onCreated={(refund) => {
          const notice: RefundNotice = {
            tone: 'success',
            text: `Refund ${refund.refundNumber} for ${formatINR(refund.amount)} requested. It needs approval before any money moves.`,
          };
          void navigate(`/refunds/${refund.id}`, { state: { notice } });
        }}
      />
    </>
  );
}
