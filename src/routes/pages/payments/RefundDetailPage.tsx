import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';

import { PageHeader } from '@/components/admin/Layout';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Skeleton } from '@/components/ui/Skeleton';
import { useDocumentDownload } from '@/features/orders';
import {
  CreditNoteCard,
  RefundActionBar,
  RefundItemsCard,
  RefundStatusBadge,
  RefundSummaryCard,
  RefundTimelineCard,
  useRefund,
  UUID,
  type RefundDetail,
  type RefundNotice,
} from '@/features/payments';
import { isNotFound } from '@/lib/apiClient';
import { usePermission } from '@/lib/permissions';
import { useSessionStore } from '@/stores/sessionStore';

import { NotFoundPage } from '../ErrorPages';

type LinkState = { listSearch?: string; notice?: RefundNotice } | null;

/** `/refunds/:refundId` — the refund with its next steps (ADMIN_SITEMAP.md A-07). */
export function RefundDetailPage() {
  const { refundId = '' } = useParams();
  if (!UUID.test(refundId)) return <NotFoundPage />;
  return <RefundDetailView refundId={refundId} />;
}

function RefundDetailView({ refundId }: { refundId: string }) {
  const location = useLocation();
  const state = location.state as LinkState;
  const listSearch = state?.listSearch ?? '';
  const [notice, setNotice] = useState<RefundNotice>(state?.notice ?? null);
  const refund = useRefund(refundId);

  if (refund.isPending) return <Skeleton className="h-96" />;
  if (refund.isError) {
    if (isNotFound(refund.error)) return <NotFoundPage />;
    return <ErrorState error={refund.error} onRetry={() => void refund.refetch()} />;
  }
  return (
    <RefundView
      refund={refund.data}
      back={listSearch === '' ? '/refunds' : `/refunds?${listSearch}`}
      notice={notice}
      onNotice={setNotice}
    />
  );
}

function RefundView({
  refund: r,
  back,
  notice,
  onNotice,
}: {
  refund: RefundDetail;
  back: string;
  notice: RefundNotice;
  onNotice: (notice: RefundNotice) => void;
}) {
  const viewerId = useSessionStore((state) => state.user?.id ?? null);
  const canSeeAudit = usePermission('audit_logs.view');
  const canSeePayment = usePermission('payments.view');
  // The PDF comes from the order route, which checks `orders.view`.
  const canSeeOrder = usePermission('orders.view');
  const documents = useDocumentDownload(r.orderId);

  return (
    <>
      <PageHeader
        title={r.refundNumber}
        back={{ to: back, label: 'Refunds' }}
        status={<RefundStatusBadge status={r.status} />}
      >
        <p className="mt-2 text-sm text-ink-600">
          Order <Link to={`/orders/${r.orderId}`}>{r.orderNumber}</Link>
          {canSeeAudit && (
            <>
              {' · '}
              <Link to={`/audit-logs?entityType=Refund&entityId=${r.id}`}>Audit trail</Link>
            </>
          )}
        </p>
      </PageHeader>
      {notice !== null && (
        <FormAlert tone={notice.tone} className="mb-6">
          {notice.text}
        </FormAlert>
      )}
      {r.status === 'PROCESSING' && r.method === 'ORIGINAL_PAYMENT_METHOD' && (
        <FormAlert tone="info" className="mb-6">
          The payment gateway has this refund. It completes on its own when the gateway confirms it.
        </FormAlert>
      )}
      <RefundActionBar refund={r} onNotice={onNotice} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <RefundItemsCard refund={r} />
          <RefundTimelineCard refund={r} />
        </div>
        <div className="space-y-6">
          <RefundSummaryCard refund={r} viewerId={viewerId} canSeePayment={canSeePayment} />
          <CreditNoteCard
            refund={r}
            canDownload={canSeeOrder}
            busy={documents.busy !== null}
            problem={documents.problem}
            onDownload={() => {
              if (r.creditNote === null) return;
              void documents.download({
                id: r.creditNote.id,
                invoiceNumber: r.creditNote.number,
                type: 'CREDIT_NOTE',
                issuedAt: r.creditNote.issuedAt,
              });
            }}
          />
        </div>
      </div>
    </>
  );
}
