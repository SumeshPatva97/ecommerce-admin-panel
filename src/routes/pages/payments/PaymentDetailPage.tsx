import { Link, useParams } from 'react-router';

import { PageHeader } from '@/components/admin/Layout';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { PaymentStatusBadge } from '@/features/orders';
import {
  PaymentSummaryCard,
  ReconciliationCard,
  TransactionsCard,
  usePayment,
  UUID,
} from '@/features/payments';
import { isNotFound } from '@/lib/apiClient';
import { usePermission } from '@/lib/permissions';

import { NotFoundPage } from '../ErrorPages';

/** `/payments/:paymentId` — one payment attempt and its gateway timeline. Read only. */
export function PaymentDetailPage() {
  const { paymentId = '' } = useParams();
  if (!UUID.test(paymentId)) return <NotFoundPage />;
  return <PaymentDetailView paymentId={paymentId} />;
}

function PaymentDetailView({ paymentId }: { paymentId: string }) {
  const payment = usePayment(paymentId);
  const canSeeRefunds = usePermission('refunds.view');

  if (payment.isPending) return <Skeleton className="h-96" />;
  if (payment.isError) {
    if (isNotFound(payment.error)) return <NotFoundPage />;
    return <ErrorState error={payment.error} onRetry={() => void payment.refetch()} />;
  }
  const p = payment.data;

  return (
    <>
      <PageHeader
        title={`Payment ${p.orderNumber}`}
        back={{ to: '/payments', label: 'Payments' }}
        status={<PaymentStatusBadge status={p.status} />}
      >
        <p className="mt-2 text-sm text-ink-600">
          Attempt {p.attemptNo} · <Link to={`/orders/${p.orderId}`}>Open the order</Link>
          {canSeeRefunds && (
            <>
              {' · '}
              <Link to={`/refunds?orderId=${p.orderId}`}>Refunds of this order</Link>
            </>
          )}
        </p>
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <TransactionsCard payment={p} />
        </div>
        <div className="space-y-6">
          <ReconciliationCard payment={p} />
          <PaymentSummaryCard payment={p} />
        </div>
      </div>
    </>
  );
}
