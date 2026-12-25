import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonClasses } from '@/components/ui/Button';
import { CheckboxField, SelectField, TextField } from '@/components/ui/Field';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { MasterFilters, useListParams } from '@/features/catalog';
import {
  createShippingMethod,
  deleteShippingMethod,
  etaText,
  getShippingMethod,
  listShippingMethods,
  METHOD_FIELDS,
  methodBody,
  methodSchema,
  methodValues,
  RATE_TYPE_LABELS,
  RATE_TYPES,
  shippingMethodKeys,
  TextAreaField,
  updateShippingMethod,
  type MethodListQuery,
  type MethodValues,
  type ShippingMethod,
} from '@/features/shipments';
import { isNotFound, STALE } from '@/lib/apiClient';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { formatINR } from '@/lib/money';
import { usePermission } from '@/lib/permissions';
import { forgetDeleted } from '@/lib/queryCache';

import { NotFoundPage } from '../ErrorPages';
import { ShipmentTabs } from './ShipmentTabs';

function MethodStatusBadge({ method }: { method: ShippingMethod }) {
  if (method.deleted) return <Badge tone="danger">Deleted</Badge>;
  return method.status === 'ACTIVE' ? (
    <Badge tone="ok">Active</Badge>
  ) : (
    <Badge tone="muted">Inactive</Badge>
  );
}

function freeAboveText(m: ShippingMethod): string {
  if (m.freeAbove !== null) return formatINR(m.freeAbove);
  return m.rateType === 'FREE_ABOVE' ? 'Shop setting' : '—';
}

/** `/shipping/methods` — the Shipping methods tab of Shipments. */
export function ShippingMethodListPage() {
  const { page, q, status, update, hrefFor, filtered } = useListParams('/shipping/methods');
  const canCreate = usePermission('shipping.create');
  const query: MethodListQuery = {
    page,
    ...(q.length >= 1 ? { q: q.slice(0, 100) } : {}),
    ...(status !== undefined ? { status } : {}),
  };
  const methods = useQuery({
    queryKey: shippingMethodKeys.list(query),
    queryFn: ({ signal }) => listShippingMethods(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Shipments"
        actions={
          canCreate ? (
            <Link to="/shipping/methods/new" className={buttonClasses({ size: 'sm' })}>
              New shipping method
            </Link>
          ) : undefined
        }
      />
      <ShipmentTabs />
      <MasterFilters
        label="Filter shipping methods"
        q={q}
        status={status}
        placeholder="Name or code"
        onChange={update}
      />
      {methods.isPending ? (
        <Skeleton className="h-64" />
      ) : methods.isError ? (
        <ErrorState error={methods.error} onRetry={() => void methods.refetch()} />
      ) : methods.data.items.length === 0 ? (
        <EmptyState
          title={filtered ? 'No shipping methods match these filters' : 'No shipping methods yet'}
        >
          {filtered
            ? 'Try another search or clear the filters.'
            : 'Customers cannot check out until at least one method is active.'}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {methods.data.meta?.totalItems ?? methods.data.items.length} shipping methods
          </p>
          <TableWrap label="Shipping methods">
            <thead>
              <tr>
                <th className={th}>Method</th>
                <th className={th}>Type</th>
                <th className={th}>Charge</th>
                <th className={th}>Free above</th>
                <th className={th}>Delivery</th>
                <th className={th}>COD</th>
                <th className={th}>Order</th>
                <th className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {methods.data.items.map((m) => (
                <tr key={m.id}>
                  <td className={td}>
                    <Link to={`/shipping/methods/${m.id}`} className="font-semibold text-wine-800">
                      {m.name}
                    </Link>
                    <div className="break-all text-ink-600">{m.code}</div>
                  </td>
                  <td className={td}>{RATE_TYPE_LABELS[m.rateType]}</td>
                  <td className={td}>{formatINR(m.charge)}</td>
                  <td className={td}>{freeAboveText(m)}</td>
                  <td className={td}>{etaText(m.estimatedDaysMin, m.estimatedDaysMax)}</td>
                  <td className={td}>
                    {m.codAllowed ? `Yes · fee ${formatINR(m.codCharge)}` : 'No'}
                  </td>
                  <td className={td}>{m.sortOrder}</td>
                  <td className={td}>
                    <MethodStatusBadge method={m} />
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination
            page={page}
            totalPages={methods.data.meta?.totalPages ?? 1}
            hrefFor={hrefFor}
          />
        </>
      )}
    </>
  );
}

/** `/shipping/methods/new` and `/shipping/methods/:methodId`. */
export function ShippingMethodEditPage() {
  const { methodId } = useParams();
  const method = useQuery({
    queryKey: shippingMethodKeys.detail(methodId ?? ''),
    queryFn: ({ signal }) => getShippingMethod(methodId ?? '', signal),
    enabled: methodId !== undefined,
  });
  if (methodId !== undefined && method.isPending) return <Skeleton className="h-96" />;
  if (method.isError) {
    if (isNotFound(method.error)) return <NotFoundPage />;
    return <ErrorState error={method.error} onRetry={() => void method.refetch()} />;
  }
  return <MethodForm key={methodId ?? 'new'} method={method.data ?? null} />;
}

function MethodForm({ method }: { method: ShippingMethod | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const creating = method === null;
  const canCreate = usePermission('shipping.create');
  const canUpdate = usePermission('shipping.update');
  const canDelete = usePermission('shipping.delete');
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saved, setSaved] = useState<string | null>(
    (location.state as { saved?: string } | null)?.saved ?? null,
  );
  const [confirming, setConfirming] = useState(false);

  const lock = creating
    ? canCreate
      ? null
      : 'You cannot create shipping methods.'
    : method.deleted
      ? 'This shipping method is deleted. It stays on the orders that used it.'
      : canUpdate
        ? null
        : 'You can see this shipping method but not change it.';
  const readOnly = lock !== null;

  const {
    register,
    handleSubmit,
    setError,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<MethodValues>({
    resolver: zodResolver(methodSchema),
    defaultValues: methodValues(method),
  });
  const rateType = useWatch({ control, name: 'rateType' });
  const codAllowed = useWatch({ control, name: 'codAllowed' });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: shippingMethodKeys.all() });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setSaved(null);
    try {
      const body = methodBody(values);
      if (creating) {
        const created = await withReauth(() => createShippingMethod(body));
        refresh();
        void navigate(`/shipping/methods/${created.id}`, {
          replace: true,
          state: { saved: 'Shipping method created.' },
        });
        return;
      }
      const updated = await withReauth(() => updateShippingMethod(method.id, body));
      queryClient.setQueryData(shippingMethodKeys.detail(method.id), updated);
      reset(methodValues(updated));
      refresh();
      setSaved('Changes saved.');
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, METHOD_FIELDS, { status: 'active' }));
    }
  });

  return (
    <>
      <PageHeader
        title={creating ? 'New shipping method' : method.name}
        back={{ to: '/shipping/methods', label: 'Shipping methods' }}
        status={method !== null ? <MethodStatusBadge method={method} /> : undefined}
        actions={
          method !== null && !method.deleted && canDelete ? (
            <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
              Delete shipping method
            </Button>
          ) : undefined
        }
      />
      {confirming && method !== null && (
        <ConfirmDialog
          title={`Delete ${method.name}?`}
          consequences={[
            'Customers can no longer choose it at checkout.',
            'A method already used by orders cannot be deleted; make it inactive instead.',
            'A deleted method cannot be restored here. The change is kept in the audit log.',
          ]}
          confirmLabel="Delete shipping method"
          danger
          onClose={() => setConfirming(false)}
          onConfirm={async () => {
            await withReauth(() => deleteShippingMethod(method.id));
            await navigate('/shipping/methods', { replace: true });
            forgetDeleted(
              queryClient,
              [...shippingMethodKeys.all(), 'list'],
              shippingMethodKeys.detail(method.id),
            );
          }}
        />
      )}
      {lock !== null && (
        <FormAlert tone="info" className="mb-6">
          {lock}
        </FormAlert>
      )}
      <form onSubmit={submit} noValidate className="max-w-3xl space-y-6">
        <FormAlert problem={problem} />
        {saved !== null && <FormAlert tone="success">{saved}</FormAlert>}
        <fieldset disabled={readOnly} className="space-y-6">
          <Card title="Details">
            <div className="space-y-4">
              <TextField
                label="Name"
                required
                maxLength={100}
                hint="Shown to customers at checkout."
                error={errors.name?.message}
                {...register('name')}
              />
              <TextField
                label="Code"
                required
                maxLength={20}
                hint="2–20 capital letters or underscores, e.g. STANDARD."
                className="max-w-xs"
                error={errors.code?.message}
                {...register('code')}
              />
              <TextAreaField
                label="Description"
                hint="Shown at checkout. Up to 500 characters."
                error={errors.description?.message}
                {...register('description')}
              />
              <TextField
                label="Sort order"
                required
                inputMode="numeric"
                hint="Lower numbers come first at checkout."
                className="max-w-xs"
                error={errors.sortOrder?.message}
                {...register('sortOrder')}
              />
              <CheckboxField label="Active (customers can choose it)" {...register('active')} />
            </div>
          </Card>
          <Card title="Charge">
            <div className="space-y-4">
              <SelectField
                label="Type"
                required
                className="max-w-sm"
                error={errors.rateType?.message}
                {...register('rateType')}
              >
                {RATE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {RATE_TYPE_LABELS[t]}
                  </option>
                ))}
              </SelectField>
              {(rateType === 'WEIGHT_BASED' || rateType === 'ZONE_BASED') && (
                <FormAlert tone="info">
                  The shop does not price by weight or zone yet (courier decision OQ-07 is open):
                  customers pay the charge below.
                </FormAlert>
              )}
              <TextField
                label="Charge (₹)"
                required
                inputMode="decimal"
                hint="0 makes the method free. GST on shipping follows the tax settings."
                className="max-w-xs"
                error={errors.charge?.message}
                {...register('charge')}
              />
              <TextField
                label="Free above (₹)"
                inputMode="decimal"
                hint={
                  rateType === 'FREE_ABOVE'
                    ? 'Orders of this value or more ship free. Empty uses the shop-wide amount from Settings.'
                    : 'Orders of this value or more ship free. Empty means never free.'
                }
                className="max-w-xs"
                error={errors.freeAbove?.message}
                {...register('freeAbove')}
              />
            </div>
          </Card>
          <Card title="Delivery and cash on delivery">
            <div className="space-y-4">
              <div className="flex flex-wrap gap-4">
                <TextField
                  label="Delivery days from"
                  inputMode="numeric"
                  className="w-44"
                  error={errors.estimatedDaysMin?.message}
                  {...register('estimatedDaysMin')}
                />
                <TextField
                  label="Delivery days to"
                  inputMode="numeric"
                  className="w-44"
                  error={errors.estimatedDaysMax?.message}
                  {...register('estimatedDaysMax')}
                />
              </div>
              <CheckboxField
                label="Cash on delivery allowed (only when COD is on in Settings)"
                {...register('codAllowed')}
              />
              {codAllowed && (
                <TextField
                  label="COD fee (₹)"
                  required
                  inputMode="decimal"
                  className="max-w-xs"
                  error={errors.codCharge?.message}
                  {...register('codCharge')}
                />
              )}
            </div>
          </Card>
        </fieldset>
        {!readOnly && (
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : creating ? 'Create shipping method' : 'Save changes'}
          </Button>
        )}
      </form>
    </>
  );
}
