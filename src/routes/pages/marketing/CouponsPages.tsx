import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';

import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { CheckboxField, SelectField, TextField } from '@/components/ui/Field';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { FilterSelect, TextAreaField } from '@/features/catalog';
import {
  APPLICABILITY_KEYS,
  changedFields,
  ConfirmAction,
  COUPON_VALIDITY_FILTERS,
  couponActions,
  couponBody,
  couponEditBody,
  couponSchema,
  CouponStatusBadge,
  CouponValidityBadge,
  couponValues,
  createCoupon,
  deleteCoupon,
  DISCOUNT_TYPES,
  discountText,
  getCoupon,
  listCoupons,
  listCouponUsage,
  ListFilters,
  MarketingScreenNotice,
  marketingKeys,
  oneOf,
  optionalDateTime,
  TargetListField,
  updateCoupon,
  USAGE_STATUSES,
  UsageStatusBadge,
  useUrlFilters,
  windowText,
  type ApplicabilityKey,
  type Coupon,
  type CouponQuery,
  type CouponValues,
  type TargetKind,
  type UsageQuery,
} from '@/features/marketing';
import { isNotFound, STALE } from '@/lib/apiClient';
import { cn } from '@/lib/cn';
import { applyApiError, toProblem, type FormProblem } from '@/lib/forms';
import { formatINR } from '@/lib/money';
import { can, usePermission } from '@/lib/permissions';
import { forgetDeleted } from '@/lib/queryCache';
import { useSessionStore } from '@/stores/sessionStore';

import { NotFoundPage } from '../ErrorPages';

const usedText = (c: Coupon) =>
  c.usageLimitEnabled && c.usageLimit !== null
    ? `${c.usedCount} / ${c.usageLimit}`
    : `${c.usedCount} / no limit`;

/** `/coupons` — Marketing › Coupons (ADMIN_SITEMAP A-23). */
export function CouponListPage() {
  const { page, values, update, hrefFor, filtered } = useUrlFilters('/coupons', [
    'q',
    'status',
    'validity',
    'discountType',
  ]);
  const canCreate = usePermission('coupons.create');
  const status = oneOf(values.status, ['ACTIVE', 'INACTIVE'] as const);
  const validity = oneOf(values.validity, ['active', 'scheduled', 'expired'] as const);
  const discountType = oneOf(values.discountType, ['PERCENTAGE', 'FIXED_AMOUNT'] as const);
  const query: CouponQuery = {
    page,
    ...(values.q !== '' ? { q: values.q } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(validity !== undefined ? { validity } : {}),
    ...(discountType !== undefined ? { discountType } : {}),
  };
  const coupons = useQuery({
    queryKey: marketingKeys.coupons.list(query),
    queryFn: ({ signal }) => listCoupons(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Coupons"
        actions={
          canCreate ? (
            <Link to="/coupons/new" className={buttonClasses({ size: 'sm' })}>
              New coupon
            </Link>
          ) : undefined
        }
      />
      <MarketingScreenNotice />
      <ListFilters
        label="Filter coupons"
        q={values.q}
        placeholder="Code or description"
        onSearch={(q) => update({ q })}
      >
        <FilterSelect
          label="Status"
          value={status ?? ''}
          onChange={(value) => update({ status: value })}
          options={[
            { value: '', label: 'All' },
            { value: 'ACTIVE', label: 'Active' },
            { value: 'INACTIVE', label: 'Inactive' },
          ]}
        />
        <FilterSelect
          label="Validity"
          value={validity ?? ''}
          onChange={(value) => update({ validity: value })}
          options={[{ value: '', label: 'Any' }, ...COUPON_VALIDITY_FILTERS]}
        />
        <FilterSelect
          label="Type"
          value={discountType ?? ''}
          onChange={(value) => update({ discountType: value })}
          options={[{ value: '', label: 'All' }, ...DISCOUNT_TYPES]}
        />
      </ListFilters>
      {coupons.isPending ? (
        <Skeleton className="h-64" />
      ) : coupons.isError ? (
        <ErrorState error={coupons.error} onRetry={() => void coupons.refetch()} />
      ) : coupons.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No coupons match these filters' : 'No coupons yet'}>
          {filtered ? 'Try another search or clear the filters.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {coupons.data.meta?.totalItems ?? coupons.data.items.length} coupons
          </p>
          <TableWrap label="Coupons">
            <thead>
              <tr>
                <th className={th}>Code</th>
                <th className={th}>Discount</th>
                <th className={th}>Min order</th>
                <th className={th}>Validity</th>
                <th className={th}>Used / limit</th>
                <th className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {coupons.data.items.map((c) => (
                <tr key={c.id}>
                  <td className={td}>
                    <Link to={`/coupons/${c.id}`} className="font-semibold text-wine-800">
                      {c.code}
                    </Link>
                    {c.description !== null && (
                      <div className="max-w-xs break-words text-ink-600">{c.description}</div>
                    )}
                  </td>
                  <td className={td}>
                    {discountText(c.discountType, c.discountValue, c.maxDiscountAmount)}
                  </td>
                  <td className={td}>
                    {c.minOrderValue === null ? '—' : formatINR(c.minOrderValue)}
                  </td>
                  <td className={td}>
                    <div className="mb-1">
                      <CouponValidityBadge validity={c.validity} />
                    </div>
                    <div className="text-ink-600">{windowText(c.startsAt, c.expiresAt)}</div>
                  </td>
                  <td className={cn(td, 'tabular-nums')}>{usedText(c)}</td>
                  <td className={td}>
                    <CouponStatusBadge status={c.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination
            page={page}
            totalPages={coupons.data.meta?.totalPages ?? 1}
            hrefFor={hrefFor}
          />
        </>
      )}
    </>
  );
}

/** `/coupons/new` and `/coupons/:couponId` (ADMIN_SITEMAP A-24): Details and Usage. */
export function CouponEditPage() {
  const { couponId } = useParams();
  const coupon = useQuery({
    queryKey: marketingKeys.coupons.detail(couponId ?? ''),
    queryFn: ({ signal }) => getCoupon(couponId ?? '', signal),
    enabled: couponId !== undefined,
  });
  if (couponId !== undefined && coupon.isPending) return <Skeleton className="h-96" />;
  if (coupon.isError) {
    if (isNotFound(coupon.error)) return <NotFoundPage />;
    return <ErrorState error={coupon.error} onRetry={() => void coupon.refetch()} />;
  }
  return <CouponScreen key={couponId ?? 'new'} coupon={coupon.data ?? null} />;
}

function CouponScreen({ coupon }: { coupon: Coupon | null }) {
  const location = useLocation();
  const [params] = useSearchParams();
  const onUsage = coupon !== null && params.get('tab') === 'usage';
  const [saved, setSaved] = useState<string | null>(
    (location.state as { saved?: string } | null)?.saved ?? null,
  );
  const [problem, setProblem] = useState<FormProblem | null>(null);

  return (
    <>
      <PageHeader
        title={coupon === null ? 'New coupon' : coupon.code}
        back={{ to: '/coupons', label: 'Coupons' }}
        status={
          coupon !== null ? (
            <>
              <CouponStatusBadge status={coupon.status} />
              <CouponValidityBadge validity={coupon.validity} />
            </>
          ) : undefined
        }
        actions={
          coupon !== null ? (
            <CouponHeaderActions
              coupon={coupon}
              onDone={(message) => {
                setProblem(null);
                setSaved(message);
              }}
              onProblem={(next) => {
                setSaved(null);
                setProblem(next);
              }}
            />
          ) : undefined
        }
      />
      <MarketingScreenNotice />
      {coupon !== null && (
        <nav aria-label="Coupon sections" className="mb-6 flex gap-1 border-b border-line-200">
          <SectionLink to={`/coupons/${coupon.id}`} current={!onUsage}>
            Details
          </SectionLink>
          <SectionLink to={`/coupons/${coupon.id}?tab=usage`} current={onUsage}>
            Usage ({coupon.usedCount})
          </SectionLink>
        </nav>
      )}
      <FormAlert problem={problem} className="mb-4" />
      {saved !== null && (
        <FormAlert tone="success" className="mb-4">
          {saved}
        </FormAlert>
      )}
      {/* The form stays mounted on the Usage tab, so unsaved changes survive a look at usage. */}
      <div hidden={onUsage}>
        <CouponForm
          coupon={coupon}
          onSaved={(message) => {
            setProblem(null);
            setSaved(message);
          }}
          onStart={() => {
            setProblem(null);
            setSaved(null);
          }}
        />
      </div>
      {onUsage && <CouponUsagePanel coupon={coupon} />}
    </>
  );
}

function SectionLink({
  to,
  current,
  children,
}: {
  to: string;
  current: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      aria-current={current ? 'page' : undefined}
      className={cn(
        '-mb-px inline-flex min-h-11 items-center border-b-2 px-4 text-sm no-underline',
        current
          ? 'border-wine-700 font-semibold text-wine-800'
          : 'border-transparent text-ink-600 hover:text-ink-900',
      )}
    >
      {children}
    </Link>
  );
}

/** The viewer's permission check, for rules that look at several keys. */
function useCheck() {
  const permissions = useSessionStore((state) => state.permissions);
  const isSuperadmin = useSessionStore((state) => state.user?.isSuperadmin === true);
  return (perm: string) => can(permissions, isSuperadmin, perm);
}

function CouponHeaderActions({
  coupon,
  onDone,
  onProblem,
}: {
  coupon: Coupon;
  onDone: (message: string) => void;
  onProblem: (problem: FormProblem) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const check = useCheck();
  const actions = couponActions(coupon, check);
  const [busy, setBusy] = useState(false);

  const store = (next: Coupon) => {
    queryClient.setQueryData(marketingKeys.coupons.detail(next.id), next);
    void queryClient.invalidateQueries({ queryKey: marketingKeys.coupons.all() });
  };

  const activate = async () => {
    setBusy(true);
    try {
      store(await withReauth(() => updateCoupon(coupon.id, { status: 'ACTIVE' })));
      onDone('Coupon activated.');
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) onProblem(toProblem(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {actions.canActivate && (
        <Button size="sm" disabled={busy} onClick={() => void activate()}>
          {busy ? 'Activating…' : 'Activate'}
        </Button>
      )}
      {actions.canDeactivate && (
        <ConfirmAction
          label="Deactivate"
          title={`Deactivate ${coupon.code}?`}
          consequences={[
            'Shoppers can no longer apply this code.',
            'Orders already placed keep their discount.',
            'You can activate it again later.',
          ]}
          onConfirm={async () => {
            store(await updateCoupon(coupon.id, { status: 'INACTIVE' }));
            onDone('Coupon deactivated.');
          }}
        />
      )}
      {actions.canDelete && (
        <ConfirmAction
          label="Delete coupon"
          title={`Delete ${coupon.code}?`}
          variant="danger"
          consequences={[
            'The coupon is removed from the list and cannot be applied.',
            'Its code stays taken; a new coupon cannot reuse it.',
            'A coupon that has been used cannot be deleted; deactivate it instead.',
          ]}
          onConfirm={async () => {
            await deleteCoupon(coupon.id);
            await navigate('/coupons', { replace: true });
            forgetDeleted(
              queryClient,
              [...marketingKeys.coupons.all(), 'list'],
              marketingKeys.coupons.detail(coupon.id),
            );
          }}
        />
      )}
    </>
  );
}

const COUPON_FIELDS = [
  'code',
  'description',
  'discountType',
  'discountValue',
  'maxDiscountAmount',
  'minOrderValue',
  'startsAt',
  'expiresAt',
  'usageLimit',
  'perCustomerLimit',
  ...APPLICABILITY_KEYS.map((key) => `applicability.${key}` as const),
] as const;

const TARGETS: { key: ApplicabilityKey; kind: TargetKind; legend: string }[] = [
  { key: 'includeProductIds', kind: 'PRODUCT', legend: 'Only these products' },
  { key: 'includeCategoryIds', kind: 'CATEGORY', legend: 'Only these categories' },
  { key: 'includeBrandIds', kind: 'BRAND', legend: 'Only these brands' },
  { key: 'includeCollectionIds', kind: 'COLLECTION', legend: 'Only these collections' },
  { key: 'excludeProductIds', kind: 'PRODUCT', legend: 'Never these products' },
  { key: 'excludeCategoryIds', kind: 'CATEGORY', legend: 'Never these categories' },
  { key: 'excludeBrandIds', kind: 'BRAND', legend: 'Never these brands' },
  { key: 'excludeCollectionIds', kind: 'COLLECTION', legend: 'Never these collections' },
];

function CouponForm({
  coupon,
  onSaved,
  onStart,
}: {
  coupon: Coupon | null;
  onSaved: (message: string) => void;
  onStart: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const creating = coupon === null;
  const canCreate = usePermission('coupons.create');
  const canUpdate = usePermission('coupons.update');
  const usedCount = coupon?.usedCount ?? 0;
  const schema = useMemo(() => couponSchema({ creating, usedCount }), [creating, usedCount]);
  const [baseline, setBaseline] = useState(() => couponValues(coupon));
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const lock = creating
    ? canCreate
      ? null
      : 'You cannot create coupons.'
    : canUpdate
      ? null
      : 'You can see this coupon but not change it.';
  const readOnly = lock !== null;

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<CouponValues>({ resolver: zodResolver(schema), defaultValues: baseline });

  const discountType = useWatch({ control, name: 'discountType' });
  const limitEnabled = useWatch({ control, name: 'usageLimitEnabled' });
  const applicability = useWatch({ control, name: 'applicability' });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setNotice(null);
    onStart();
    try {
      if (creating) {
        const created = await withReauth(() => createCoupon(couponBody(values)));
        queryClient.setQueryData(marketingKeys.coupons.detail(created.id), created);
        void queryClient.invalidateQueries({ queryKey: marketingKeys.coupons.all() });
        void navigate(`/coupons/${created.id}`, {
          replace: true,
          state: { saved: 'Coupon created.' },
        });
        return;
      }
      // The form sends only the fields that changed.
      const body = changedFields(couponEditBody(values), couponEditBody(baseline));
      if (Object.keys(body).length === 0) {
        setNotice('Nothing to save: no field has changed.');
        return;
      }
      const updated = await withReauth(() => updateCoupon(coupon.id, body));
      const fresh = couponValues(updated);
      setBaseline(fresh);
      reset(fresh);
      queryClient.setQueryData(marketingKeys.coupons.detail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: marketingKeys.coupons.all() });
      onSaved('Changes saved.');
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, COUPON_FIELDS));
    }
  });

  const codeLocked = !creating && usedCount > 0;

  return (
    <>
      {lock !== null && (
        <FormAlert tone="info" className="mb-6">
          {lock}
        </FormAlert>
      )}
      <form onSubmit={submit} noValidate className="max-w-3xl space-y-6">
        <FormAlert problem={problem} />
        {notice !== null && <FormAlert tone="info">{notice}</FormAlert>}
        <fieldset disabled={readOnly} className="min-w-0 space-y-6">
          <Card title="Details">
            <div className="space-y-4">
              <TextField
                label="Code"
                required
                maxLength={32}
                autoCapitalize="characters"
                autoComplete="off"
                readOnly={codeLocked}
                hint={
                  codeLocked
                    ? 'The code cannot change after the coupon has been used.'
                    : '3–32 letters, numbers, hyphens or underscores. Saved in capitals.'
                }
                error={errors.code?.message}
                {...register('code')}
              />
              <TextAreaField
                label="Description"
                rows={2}
                hint="For staff and, on public coupons, for shoppers. Up to 200 characters."
                error={errors.description?.message}
                {...register('description')}
              />
            </div>
          </Card>

          <Card title="Discount">
            <div className="grid gap-4 md:grid-cols-2">
              <SelectField
                label="Discount type"
                required
                error={errors.discountType?.message}
                {...register('discountType')}
              >
                {DISCOUNT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </SelectField>
              <TextField
                label={discountType === 'PERCENTAGE' ? 'Percentage off' : 'Amount off (₹)'}
                required
                inputMode="decimal"
                hint={discountType === 'PERCENTAGE' ? 'From 0.01 to 100.' : 'More than 0.'}
                error={errors.discountValue?.message}
                {...register('discountValue')}
              />
              {discountType === 'PERCENTAGE' && (
                <TextField
                  label="Maximum discount (₹)"
                  inputMode="decimal"
                  hint="Recommended. Empty: no cap."
                  error={errors.maxDiscountAmount?.message}
                  {...register('maxDiscountAmount')}
                />
              )}
              <TextField
                label="Minimum order value (₹)"
                inputMode="decimal"
                hint="Empty: no minimum."
                error={errors.minOrderValue?.message}
                {...register('minOrderValue')}
              />
            </div>
          </Card>

          <Card title="Schedule">
            <p className="mb-4 text-sm text-ink-600">Times are India time (IST).</p>
            <div className="grid gap-4 md:grid-cols-2">
              <TextField
                label="Starts"
                type="datetime-local"
                required
                error={errors.startsAt?.message}
                {...register('startsAt')}
              />
              <TextField
                label="Expires"
                type="datetime-local"
                required
                hint="Must be after the start."
                error={errors.expiresAt?.message}
                {...register('expiresAt')}
              />
            </div>
          </Card>

          <Card title="Limits">
            <div className="space-y-4">
              <CheckboxField
                label="Limit the total number of uses"
                {...register('usageLimitEnabled')}
              />
              {limitEnabled && (
                <TextField
                  label="Usage limit"
                  required
                  inputMode="numeric"
                  className="max-w-xs"
                  hint={
                    creating
                      ? 'A whole number, at least 1.'
                      : `A whole number, at least 1 and not below the ${usedCount} uses so far.`
                  }
                  error={errors.usageLimit?.message}
                  {...register('usageLimit')}
                />
              )}
              <TextField
                label="Uses per customer"
                inputMode="numeric"
                className="max-w-xs"
                hint="Empty: no limit per customer."
                error={errors.perCustomerLimit?.message}
                {...register('perCustomerLimit')}
              />
              <CheckboxField label="First order only" {...register('firstOrderOnly')} />
              <CheckboxField
                label="Can be used on items that already have a promotion"
                {...register('isCombinableWithPromotions')}
              />
              <CheckboxField label="Public coupon (shown to shoppers)" {...register('isPublic')} />
              {creating && (
                <CheckboxField label="Active (shoppers can apply it)" {...register('active')} />
              )}
            </div>
          </Card>

          <Card title="Applies to">
            <p className="mb-4 text-sm text-ink-600">
              With nothing under “Only these”, the coupon applies to the whole catalog. “Never
              these” always wins.
            </p>
            <div className="space-y-6">
              {TARGETS.map((t) => (
                <TargetListField
                  key={t.key}
                  kind={t.kind}
                  legend={t.legend}
                  value={applicability[t.key]}
                  disabled={readOnly}
                  error={errors.applicability?.[t.key]?.message}
                  onChange={(ids) => setValue(`applicability.${t.key}`, ids, { shouldDirty: true })}
                />
              ))}
            </div>
          </Card>
        </fieldset>
        {!readOnly && (
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : creating ? 'Create coupon' : 'Save changes'}
          </Button>
        )}
      </form>
    </>
  );
}

function CouponUsagePanel({ coupon }: { coupon: Coupon }) {
  const { page, values, update, hrefFor, filtered } = useUrlFilters(
    `/coupons/${coupon.id}`,
    ['usageStatus'],
    'usagePage',
  );
  const canOrders = usePermission('orders.view');
  const canCustomers = usePermission('customers.view');
  const status = oneOf(values.usageStatus, ['RESERVED', 'REDEEMED', 'RELEASED'] as const);
  const query: UsageQuery = { page, ...(status !== undefined ? { status } : {}) };
  const usage = useQuery({
    queryKey: marketingKeys.coupons.usage(coupon.id, query),
    queryFn: ({ signal }) => listCouponUsage(coupon.id, query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });
  const summary = usage.data?.meta?.summary;

  return (
    <section aria-label="Coupon usage" className="space-y-4">
      {summary !== undefined && (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ['Redeemed', String(summary.redeemed)],
            ['Reserved', String(summary.reserved)],
            ['Released', String(summary.released)],
            ['Discount given', formatINR(summary.totalDiscount)],
          ].map(([label, value]) => (
            <div key={label} className="border border-line-200 bg-white p-4">
              <dt className="text-sm text-ink-600">{label}</dt>
              <dd className="mt-1 text-xl tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-sm text-ink-600">
        Reserved: the order is placed but not paid yet. Released: the order was not paid or was
        cancelled, so the use was given back. Discount given counts redeemed uses only.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <FilterSelect
          label="Usage status"
          value={status ?? ''}
          onChange={(value) => update({ usageStatus: value })}
          options={[{ value: '', label: 'All' }, ...USAGE_STATUSES]}
        />
      </div>
      {!canCustomers && (
        <p className="text-sm text-ink-600">
          E-mail addresses are partly hidden because you cannot view customers.
        </p>
      )}
      {usage.isPending ? (
        <Skeleton className="h-48" />
      ) : usage.isError ? (
        <ErrorState error={usage.error} onRetry={() => void usage.refetch()} />
      ) : usage.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No uses with this status' : 'Not used yet'} />
      ) : (
        <>
          <TableWrap label="Coupon usage">
            <thead>
              <tr>
                <th className={th}>Order</th>
                <th className={th}>Customer</th>
                <th className={th}>Status</th>
                <th className={th}>Discount</th>
                <th className={th}>Reserved</th>
                <th className={th}>Redeemed or released</th>
              </tr>
            </thead>
            <tbody>
              {usage.data.items.map((row) => (
                <tr key={row.id}>
                  <td className={td}>
                    {canOrders ? (
                      <Link to={`/orders/${row.orderId}`} className="font-semibold text-wine-800">
                        {row.orderNumber}
                      </Link>
                    ) : (
                      row.orderNumber
                    )}
                  </td>
                  <td className={td}>
                    {canCustomers ? (
                      <Link to={`/customers/${row.customer.id}`} className="text-wine-800">
                        {row.customer.name === '' ? 'No name' : row.customer.name}
                      </Link>
                    ) : (
                      <span>{row.customer.name === '' ? 'No name' : row.customer.name}</span>
                    )}
                    <div className="break-all text-ink-600">{row.customer.email}</div>
                  </td>
                  <td className={td}>
                    <UsageStatusBadge status={row.status} />
                  </td>
                  <td className={cn(td, 'tabular-nums')}>{formatINR(row.discountAmount)}</td>
                  <td className={td}>{optionalDateTime(row.reservedAt)}</td>
                  <td className={td}>
                    {row.status === 'RELEASED'
                      ? `Released ${optionalDateTime(row.releasedAt)}`
                      : row.status === 'REDEEMED'
                        ? `Redeemed ${optionalDateTime(row.redeemedAt)}`
                        : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination page={page} totalPages={usage.data.meta?.totalPages ?? 1} hrefFor={hrefFor} />
        </>
      )}
    </section>
  );
}
