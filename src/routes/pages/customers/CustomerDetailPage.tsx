import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';

import { PageHeader } from '@/components/admin/Layout';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  AddressesCard,
  CustomerStatusActions,
  CustomerStatusBadge,
  OrdersCard,
  PreferencesCard,
  ProfileCard,
  useCustomer,
  type CustomerNotice,
} from '@/features/customers';
import { isNotFound } from '@/lib/apiClient';
import { formatDate } from '@/lib/dates';
import { usePermission } from '@/lib/permissions';

import { NotFoundPage } from '../ErrorPages';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `/customers/:customerId` — profile, orders, addresses, consent and status (A-11). */
export function CustomerDetailPage() {
  const { customerId = '' } = useParams();
  if (!UUID.test(customerId)) return <NotFoundPage />;
  return <CustomerDetail customerId={customerId} />;
}

function CustomerDetail({ customerId }: { customerId: string }) {
  const location = useLocation();
  const listSearch = (location.state as { listSearch?: string } | null)?.listSearch ?? '';
  const canSeeAudit = usePermission('audit_logs.view');
  const customer = useCustomer(customerId);
  const [notice, setNotice] = useState<CustomerNotice>(null);

  if (customer.isPending) return <Skeleton className="h-96" />;
  if (customer.isError) {
    if (isNotFound(customer.error)) return <NotFoundPage />;
    return <ErrorState error={customer.error} onRetry={() => void customer.refetch()} />;
  }
  const c = customer.data;

  return (
    <>
      <PageHeader
        title={c.name}
        back={{
          to: listSearch === '' ? '/customers' : `/customers?${listSearch}`,
          label: 'Customers',
        }}
        status={<CustomerStatusBadge status={c.status} />}
      >
        <p className="mt-2 text-sm text-ink-600">
          Customer since {formatDate(c.createdAt)}
          {canSeeAudit && (
            <>
              {' · '}
              <Link to={`/audit-logs?entityType=User&entityId=${c.id}`}>Activity</Link>
            </>
          )}
        </p>
      </PageHeader>
      {notice !== null && (
        <FormAlert tone={notice.tone} className="mb-6">
          {notice.text}
        </FormAlert>
      )}
      {c.anonymizedAt !== null && (
        <FormAlert tone="info" className="mb-6">
          This account was anonymised on {formatDate(c.anonymizedAt)}. Personal details were
          removed.
        </FormAlert>
      )}
      <CustomerStatusActions customer={c} onNotice={setNotice} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <OrdersCard customer={c} />
          <AddressesCard customer={c} />
        </div>
        <div className="space-y-6">
          <ProfileCard customer={c} />
          <PreferencesCard customer={c} />
        </div>
      </div>
    </>
  );
}
