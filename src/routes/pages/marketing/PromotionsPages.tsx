import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { CheckboxField, SelectField, TextField } from '@/components/ui/Field';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { FilterSelect } from '@/features/catalog';
import {
  changedFields,
  ConfirmAction,
  countOf,
  createPromotion,
  DateFilter,
  deletePromotion,
  DISCOUNT_TYPES,
  discountText,
  getPromotion,
  isStaleState,
  listPromotions,
  ListFilters,
  MarketingScreenNotice,
  marketingKeys,
  oneOf,
  pausePromotion,
  promotionActions,
  promotionBody,
  promotionEnded,
  promotionSchema,
  PromotionStatusBadge,
  promotionValues,
  PROMOTION_SCOPES,
  PROMOTION_STATUSES,
  resumePromotion,
  SCOPE_NOUNS,
  TargetListField,
  updatePromotion,
  useUrlFilters,
  windowText,
  type Promotion,
  type PromotionQuery,
  type PromotionScope,
  type PromotionValues,
} from '@/features/marketing';
import { isNotFound, STALE } from '@/lib/apiClient';
import { cn } from '@/lib/cn';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { can, usePermission } from '@/lib/permissions';
import { useSessionStore } from '@/stores/sessionStore';

import { NotFoundPage } from '../ErrorPages';

const SCOPE_VALUES = PROMOTION_SCOPES.map((s) => s.value);
const STATUS_VALUES = PROMOTION_STATUSES.map((s) => s.value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `/promotions` — Marketing › Promotions (ADMIN_SITEMAP A-25). */
export function PromotionListPage() {
  const { page, values, update, hrefFor, filtered } = useUrlFilters('/promotions', [
    'q',
    'status',
    'scope',
    'from',
    'to',
  ]);
  const canCreate = usePermission('promotions.create');
  const status = oneOf(values.status, STATUS_VALUES);
  const scope = oneOf(values.scope, SCOPE_VALUES);
  const from = DATE.test(values.from) ? values.from : undefined;
  const to = DATE.test(values.to) ? values.to : undefined;
  const query: PromotionQuery = {
    page,
    ...(values.q !== '' ? { q: values.q } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(scope !== undefined ? { scope } : {}),
    ...(from !== undefined ? { from } : {}),
    ...(to !== undefined ? { to } : {}),
  };
  const promotions = useQuery({
    queryKey: marketingKeys.promotions.list(query),
    queryFn: ({ signal }) => listPromotions(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Promotions"
        actions={
          canCreate ? (
            <Link to="/promotions/new" className={buttonClasses({ size: 'sm' })}>
              New promotion
            </Link>
          ) : undefined
        }
      />
      <MarketingScreenNotice />
      <ListFilters
        label="Filter promotions"
        q={values.q}
        placeholder="Promotion name"
        onSearch={(q) => update({ q })}
      >
        <FilterSelect
          label="Status"
          value={status ?? ''}
          onChange={(value) => update({ status: value })}
          options={[{ value: '', label: 'All' }, ...PROMOTION_STATUSES]}
        />
        <FilterSelect
          label="Applies to"
          value={scope ?? ''}
          onChange={(value) => update({ scope: value })}
          options={[{ value: '', label: 'All' }, ...PROMOTION_SCOPES]}
        />
        <DateFilter
          label="Running on or after"
          value={from ?? ''}
          onChange={(value) => update({ from: value })}
        />
        <DateFilter
          label="Starting on or before"
          value={to ?? ''}
          onChange={(value) => update({ to: value })}
        />
      </ListFilters>
      {promotions.isPending ? (
        <Skeleton className="h-64" />
      ) : promotions.isError ? (
        <ErrorState error={promotions.error} onRetry={() => void promotions.refetch()} />
      ) : promotions.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No promotions match these filters' : 'No promotions yet'}>
          {filtered ? 'Try another search or clear the filters.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {promotions.data.meta?.totalItems ?? promotions.data.items.length} promotions
          </p>
          <TableWrap label="Promotions">
            <thead>
              <tr>
                <th className={th}>Name</th>
                <th className={th}>Applies to</th>
                <th className={th}>Discount</th>
                <th className={th}>Schedule (IST)</th>
                <th className={th}>Priority</th>
                <th className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {promotions.data.items.map((p) => (
                <tr key={p.id}>
                  <td className={td}>
                    <Link to={`/promotions/${p.id}`} className="font-semibold text-wine-800">
                      {p.name}
                    </Link>
                  </td>
                  <td className={td}>{countOf(p.targetIds.length, SCOPE_NOUNS[p.scope])}</td>
                  <td className={td}>
                    {discountText(p.discountType, p.discountValue, p.maxDiscountAmount)}
                  </td>
                  <td className={cn(td, 'text-ink-600')}>{windowText(p.startsAt, p.endsAt)}</td>
                  <td className={cn(td, 'tabular-nums')}>{p.priority}</td>
                  <td className={td}>
                    <PromotionStatusBadge status={p.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination
            page={page}
            totalPages={promotions.data.meta?.totalPages ?? 1}
            hrefFor={hrefFor}
          />
        </>
      )}
    </>
  );
}

/** `/promotions/new` and `/promotions/:promotionId`: details, scope, schedule, pause/resume. */
export function PromotionEditPage() {
  const { promotionId } = useParams();
  const promotion = useQuery({
    queryKey: marketingKeys.promotions.detail(promotionId ?? ''),
    queryFn: ({ signal }) => getPromotion(promotionId ?? '', signal),
    enabled: promotionId !== undefined,
  });
  if (promotionId !== undefined && promotion.isPending) return <Skeleton className="h-96" />;
  if (promotion.isError) {
    if (isNotFound(promotion.error)) return <NotFoundPage />;
    return <ErrorState error={promotion.error} onRetry={() => void promotion.refetch()} />;
  }
  return <PromotionScreen key={promotionId ?? 'new'} promotion={promotion.data ?? null} />;
}

function PromotionScreen({ promotion }: { promotion: Promotion | null }) {
  const location = useLocation();
  const [saved, setSaved] = useState<string | null>(
    (location.state as { saved?: string } | null)?.saved ?? null,
  );
  const [problem, setProblem] = useState<FormProblem | null>(null);
  return (
    <>
      <PageHeader
        title={promotion === null ? 'New promotion' : promotion.name}
        back={{ to: '/promotions', label: 'Promotions' }}
        status={promotion !== null ? <PromotionStatusBadge status={promotion.status} /> : undefined}
        actions={
          promotion !== null ? (
            <PromotionHeaderActions
              promotion={promotion}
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
      <FormAlert problem={problem} className="mb-4" />
      {saved !== null && (
        <FormAlert tone="success" className="mb-4">
          {saved}
        </FormAlert>
      )}
      <PromotionForm
        promotion={promotion}
        onSaved={(message) => {
          setProblem(null);
          setSaved(message);
        }}
        onStart={() => {
          setProblem(null);
          setSaved(null);
        }}
      />
    </>
  );
}

function PromotionHeaderActions({
  promotion,
  onDone,
  onProblem,
}: {
  promotion: Promotion;
  onDone: (message: string) => void;
  onProblem: (problem: FormProblem) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const permissions = useSessionStore((state) => state.permissions);
  const isSuperadmin = useSessionStore((state) => state.user?.isSuperadmin === true);
  const ended = promotionEnded(promotion);
  const actions = promotionActions(promotion, ended, (perm) =>
    can(permissions, isSuperadmin, perm),
  );
  const detailKey = marketingKeys.promotions.detail(promotion.id);

  /**
   * Runs a status change. On a 409 `INVALID_STATE_TRANSITION` someone moved the promotion meanwhile:
   * the dialog closes, the page says why and loads the latest version (its buttons change with
   * it). Other failures stay in the dialog.
   */
  const change = async (run: () => Promise<Promotion>, message: string) => {
    try {
      const next = await run();
      queryClient.setQueryData(detailKey, next);
      void queryClient.invalidateQueries({ queryKey: marketingKeys.promotions.all() });
      onDone(message);
    } catch (error) {
      if (!isStaleState(error)) throw error;
      onProblem({
        message: `${(error as Error).message} The page now shows the latest version.`,
        requestId: null,
      });
      void queryClient.invalidateQueries({ queryKey: marketingKeys.promotions.all() });
    }
  };

  return (
    <>
      {actions.canPublish && (
        <ConfirmAction
          label="Publish"
          variant="primary"
          title={`Publish ${promotion.name}?`}
          consequences={[
            'It goes live at its start time, or at once if that time has passed.',
            'Prices of the chosen items drop on the storefront while it runs.',
          ]}
          onConfirm={() =>
            change(
              () => updatePromotion(promotion.id, { status: 'SCHEDULED' }),
              'Promotion published.',
            )
          }
        />
      )}
      {actions.canUnpublish && (
        <ConfirmAction
          label="Move to draft"
          title={`Move ${promotion.name} back to draft?`}
          consequences={['It will not go live until it is published again.']}
          onConfirm={() =>
            change(
              () => updatePromotion(promotion.id, { status: 'DRAFT' }),
              'Promotion moved to draft.',
            )
          }
        />
      )}
      {actions.canPause && (
        <ConfirmAction
          label="Pause"
          title={`Pause ${promotion.name}?`}
          consequences={[
            'Shoppers stop getting this discount at once.',
            'Orders already placed keep their prices.',
            'You can resume it later.',
          ]}
          onConfirm={() => change(() => pausePromotion(promotion.id), 'Promotion paused.')}
        />
      )}
      {actions.canResume && (
        <ConfirmAction
          label="Resume"
          variant="primary"
          title={`Resume ${promotion.name}?`}
          consequences={[
            'It runs again by its dates: live now, or at its start time.',
            'If its end time has passed, it becomes expired instead.',
          ]}
          onConfirm={() => change(() => resumePromotion(promotion.id), 'Promotion resumed.')}
        />
      )}
      {actions.canDelete && (
        <ConfirmAction
          label="Delete promotion"
          variant="danger"
          title={`Delete ${promotion.name}?`}
          consequences={[
            'It is removed from the list and never applies again.',
            'Its name stays taken; a new promotion cannot reuse it.',
            'A promotion applied to orders cannot be deleted.',
          ]}
          onConfirm={async () => {
            await deletePromotion(promotion.id);
            queryClient.removeQueries({ queryKey: detailKey });
            void queryClient.invalidateQueries({ queryKey: marketingKeys.promotions.all() });
            void navigate('/promotions', { replace: true });
          }}
        />
      )}
    </>
  );
}

const PROMOTION_FIELDS = [
  'name',
  'scope',
  'targetIds',
  'includeDescendants',
  'discountType',
  'discountValue',
  'maxDiscountAmount',
  'startsAt',
  'endsAt',
  'priority',
] as const;

const SCOPE_LEGENDS: Record<PromotionScope, string> = {
  PRODUCT: 'Products in this promotion',
  CATEGORY: 'Categories in this promotion',
  BRAND: 'Brands in this promotion',
  COLLECTION: 'Collections in this promotion',
};

function PromotionForm({
  promotion,
  onSaved,
  onStart,
}: {
  promotion: Promotion | null;
  onSaved: (message: string) => void;
  onStart: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const creating = promotion === null;
  const canCreate = usePermission('promotions.create');
  const canUpdate = usePermission('promotions.update');
  const ended = promotion !== null && promotionEnded(promotion);
  const schema = useMemo(() => promotionSchema({ creating }), [creating]);
  const [baseline, setBaseline] = useState(() => promotionValues(promotion));
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const lock = creating
    ? canCreate
      ? null
      : 'You cannot create promotions.'
    : canUpdate
      ? null
      : 'You can see this promotion but not change it.';
  const readOnly = lock !== null;

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<PromotionValues>({ resolver: zodResolver(schema), defaultValues: baseline });

  const scope = useWatch({ control, name: 'scope' });
  const targetIds = useWatch({ control, name: 'targetIds' });
  const discountType = useWatch({ control, name: 'discountType' });
  const scopeField = register('scope');

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setNotice(null);
    onStart();
    try {
      if (creating) {
        const created = await withReauth(() => createPromotion(promotionBody(values, true)));
        queryClient.setQueryData(marketingKeys.promotions.detail(created.id), created);
        void queryClient.invalidateQueries({ queryKey: marketingKeys.promotions.all() });
        void navigate(`/promotions/${created.id}`, {
          replace: true,
          state: { saved: 'Promotion created.' },
        });
        return;
      }
      const body = changedFields(promotionBody(values, false), promotionBody(baseline, false));
      if (Object.keys(body).length === 0) {
        setNotice('Nothing to save: no field has changed.');
        return;
      }
      // The API wants the targets whenever the scope changes.
      if (body.scope !== undefined) body.targetIds = promotionBody(values, false).targetIds;
      const updated = await withReauth(() => updatePromotion(promotion.id, body));
      const fresh = promotionValues(updated);
      setBaseline(fresh);
      reset(fresh);
      queryClient.setQueryData(marketingKeys.promotions.detail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: marketingKeys.promotions.all() });
      onSaved('Changes saved.');
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      if (isStaleState(error)) {
        void queryClient.invalidateQueries({ queryKey: marketingKeys.promotions.all() });
      }
      setProblem(applyApiError(error, setError, PROMOTION_FIELDS));
    }
  });

  return (
    <>
      {lock !== null && (
        <FormAlert tone="info" className="mb-6">
          {lock}
        </FormAlert>
      )}
      {!readOnly && ended && (
        <FormAlert tone="info" className="mb-6">
          This promotion has ended. Its dates and status cannot change any more; create a new
          promotion instead. Other fields can still be edited.
        </FormAlert>
      )}
      <form onSubmit={submit} noValidate className="max-w-3xl space-y-6">
        <FormAlert problem={problem} />
        {notice !== null && <FormAlert tone="info">{notice}</FormAlert>}
        <fieldset disabled={readOnly} className="min-w-0 space-y-6">
          <Card title="Details">
            <div className="space-y-4">
              <TextField
                label="Name"
                required
                maxLength={100}
                hint="Shoppers see the name as the offer badge. 3–100 characters, unique."
                error={errors.name?.message}
                {...register('name')}
              />
              <TextField
                label="Priority"
                inputMode="numeric"
                className="max-w-xs"
                hint={
                  creating
                    ? 'From 1 to 100. When two promotions fit an item, the lower number wins. Empty: 50.'
                    : 'From 1 to 100. When two promotions fit an item, the lower number wins.'
                }
                error={errors.priority?.message}
                {...register('priority')}
              />
            </div>
          </Card>

          <Card title="Scope">
            <div className="space-y-4">
              <SelectField
                label="Applies to"
                required
                error={errors.scope?.message}
                {...scopeField}
                onChange={(event) => {
                  void scopeField.onChange(event);
                  // Targets belong to one scope; a new scope starts empty.
                  setValue('targetIds', [], { shouldDirty: true });
                }}
              >
                {PROMOTION_SCOPES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </SelectField>
              <TargetListField
                key={scope}
                kind={scope}
                legend={SCOPE_LEGENDS[scope]}
                hint="Up to 500."
                value={targetIds}
                disabled={readOnly}
                error={errors.targetIds?.message}
                onChange={(ids) =>
                  setValue('targetIds', ids, { shouldDirty: true, shouldValidate: true })
                }
              />
              {scope === 'CATEGORY' && (
                <CheckboxField
                  label="Include sub-categories"
                  error={errors.includeDescendants?.message}
                  {...register('includeDescendants')}
                />
              )}
            </div>
          </Card>

          <Card title="Discount">
            <p className="mb-4 text-sm text-ink-600">
              Taken off each unit’s selling price. Promotions do not stack: an item gets the best
              one that fits.
            </p>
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
                label={discountType === 'PERCENTAGE' ? 'Percentage off' : 'Amount off per unit (₹)'}
                required
                inputMode="decimal"
                hint={discountType === 'PERCENTAGE' ? 'From 0.01 to 100.' : 'More than 0.'}
                error={errors.discountValue?.message}
                {...register('discountValue')}
              />
              {discountType === 'PERCENTAGE' && (
                <TextField
                  label="Maximum discount per unit (₹)"
                  inputMode="decimal"
                  hint="Empty: no cap."
                  error={errors.maxDiscountAmount?.message}
                  {...register('maxDiscountAmount')}
                />
              )}
            </div>
          </Card>

          <Card title="Schedule">
            <p className="mb-4 text-sm text-ink-600">Times are India time (IST).</p>
            <div className="grid gap-4 md:grid-cols-2">
              <TextField
                label="Starts"
                type="datetime-local"
                required
                readOnly={ended}
                error={errors.startsAt?.message}
                {...register('startsAt')}
              />
              <TextField
                label="Ends"
                type="datetime-local"
                required
                readOnly={ended}
                hint="Must be after the start."
                error={errors.endsAt?.message}
                {...register('endsAt')}
              />
            </div>
            {creating && (
              <SelectField label="After saving" required className="mt-4" {...register('publish')}>
                <option value="DRAFT">Keep as a draft (not live)</option>
                <option value="SCHEDULED">Publish (live from the start time)</option>
              </SelectField>
            )}
          </Card>
        </fieldset>
        {!readOnly && (
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : creating ? 'Create promotion' : 'Save changes'}
          </Button>
        )}
      </form>
    </>
  );
}
