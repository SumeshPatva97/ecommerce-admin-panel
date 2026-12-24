import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';

import { PageHeader } from '@/components/admin/Layout';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  ShipmentActionBar,
  ShipmentDetailsCard,
  ShipmentItemsCard,
  ShipmentStatusBadge,
  TrackingCard,
  useShipment,
  type ShipmentNotice,
} from '@/features/shipments';
import { isNotFound } from '@/lib/apiClient';
import { usePermission } from '@/lib/permissions';

import { NotFoundPage } from '../ErrorPages';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type LinkState = { listSearch?: string; created?: string } | null;

/** `/shipments/:shipmentId` — items, courier, AWB, tracking and the next steps (A-09). */
export function ShipmentDetailPage() {
  const { shipmentId = '' } = useParams();
  if (!UUID.test(shipmentId)) return <NotFoundPage />;
  return <ShipmentDetail shipmentId={shipmentId} />;
}

function ShipmentDetail({ shipmentId }: { shipmentId: string }) {
  const location = useLocation();
  const state = location.state as LinkState;
  const listSearch = state?.listSearch ?? '';
  const canSeeAudit = usePermission('audit_logs.view');
  const shipment = useShipment(shipmentId);
  const [notice, setNotice] = useState<ShipmentNotice>(() =>
    state?.created !== undefined ? { tone: 'success', text: state.created } : null,
  );

  if (shipment.isPending) return <Skeleton className="h-96" />;
  if (shipment.isError) {
    if (isNotFound(shipment.error)) return <NotFoundPage />;
    return <ErrorState error={shipment.error} onRetry={() => void shipment.refetch()} />;
  }
  const s = shipment.data;
  const units = s.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <>
      <PageHeader
        title={s.shipmentNumber}
        back={{
          to: listSearch === '' ? '/shipments' : `/shipments?${listSearch}`,
          label: 'Shipments',
        }}
        status={<ShipmentStatusBadge status={s.status} />}
      >
        <p className="mt-2 text-sm text-ink-600">
          Order <Link to={`/orders/${s.order.id}`}>{s.order.orderNumber}</Link> · {units}{' '}
          {units === 1 ? 'unit' : 'units'}
          {canSeeAudit && (
            <>
              {' · '}
              <Link to={`/audit-logs?entityType=Shipment&entityId=${s.id}`}>Audit trail</Link>
            </>
          )}
        </p>
      </PageHeader>
      {notice !== null && (
        <FormAlert tone={notice.tone} className="mb-6">
          {notice.text}
        </FormAlert>
      )}
      <ShipmentActionBar shipment={s} onNotice={setNotice} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <TrackingCard shipment={s} />
          <ShipmentItemsCard shipment={s} />
        </div>
        <div className="space-y-6">
          <ShipmentDetailsCard shipment={s} />
        </div>
      </div>
    </>
  );
}
