import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useSearchParams } from 'react-router';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { LargerScreenNotice } from '@/features/staff';
import {
  assignmentSchema,
  assignmentState,
  createAssignment,
  deleteAssignment,
  formatIstDate,
  formatPercent,
  listActiveRates,
  listAssignments,
  listHsnCodes,
  TARGET_LABELS,
  TARGET_PLURALS,
  TARGET_TYPES,
  TargetPicker,
  taxKeys,
  TaxTabs,
  todayIst,
  updateAssignment,
  type AssignmentState,
  type AssignmentValues,
  type HsnCode,
  type TaxAssignment,
  type TaxRate,
} from '@/features/tax';
import { STALE } from '@/lib/apiClient';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

const inputClass =
  'h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

const STATE_BADGE: Record<AssignmentState, { tone: BadgeTone; label: string }> = {
  CURRENT: { tone: 'ok', label: 'In effect' },
  SCHEDULED: { tone: 'info', label: 'Scheduled' },
  ENDED: { tone: 'muted', label: 'Ended' },
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * `/tax/assignments` — which HSN code and rate apply to a product or category, by date. A product
 * assignment wins over its category's. Filters and page live in the address.
 */
export function TaxAssignmentsPage() {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const canCreate = usePermission('tax.create');
  const canUpdate = usePermission('tax.update');
  const canDelete = usePermission('tax.delete');
  const page = Math.max(1, Number(params.get('page')) || 1);
  const targetType = TARGET_TYPES.find((t) => t === params.get('targetType'));
  const taxRateId = params.get('taxRateId') ?? '';
  const activeOnParam = params.get('activeOn') ?? '';
  const activeOn = DATE.test(activeOnParam) ? activeOnParam : '';
  const [draft, setDraft] = useState({ targetType: targetType ?? '', taxRateId, activeOn });
  const [editing, setEditing] = useState<TaxAssignment | 'new' | null>(null);
  const [removing, setRemoving] = useState<TaxAssignment | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const today = todayIst();

  const query = {
    page,
    ...(targetType !== undefined ? { targetType } : {}),
    ...(taxRateId !== '' ? { taxRateId } : {}),
    ...(activeOn !== '' ? { activeOn } : {}),
  };
  const rows = useQuery({
    queryKey: taxKeys.assignmentList(query),
    queryFn: ({ signal }) => listAssignments(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });
  const rates = useQuery({
    queryKey: taxKeys.rateOptions(),
    queryFn: ({ signal }) => listActiveRates(signal),
    staleTime: STALE.list,
  });

  const hrefFor = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('page');
    else next.set('page', String(n));
    const text = next.toString();
    return text === '' ? '/tax/assignments' : `/tax/assignments?${text}`;
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: taxKeys.assignments() });
  const startEditing = (value: TaxAssignment | 'new') => {
    setNotice(null);
    setEditing(value);
  };

  return (
    <>
      <PageHeader
        title="GST & tax"
        actions={
          canCreate && editing === null ? (
            <Button size="sm" onClick={() => startEditing('new')}>
              New assignment
            </Button>
          ) : undefined
        }
      />
      <TaxTabs />
      <LargerScreenNotice />
      {notice !== null && (
        <FormAlert tone="success" className="mb-4">
          {notice}
        </FormAlert>
      )}
      {editing !== null && (
        <AssignmentEditor
          key={editing === 'new' ? 'new' : editing.id}
          assignment={editing === 'new' ? null : editing}
          today={today}
          onCancel={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            setNotice(message);
            void refresh();
          }}
        />
      )}
      <form
        role="search"
        aria-label="Filter assignments"
        className="mb-4 flex flex-wrap items-end gap-3"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          const next = new URLSearchParams();
          for (const [key, value] of Object.entries(draft)) if (value !== '') next.set(key, value);
          setParams(next);
        }}
      >
        <div>
          <label htmlFor="assign-type" className="mb-1 block text-sm font-medium">
            Applies to
          </label>
          <select
            id="assign-type"
            className={inputClass}
            value={draft.targetType}
            onChange={(event) => setDraft({ ...draft, targetType: event.target.value })}
          >
            <option value="">Products and categories</option>
            {TARGET_TYPES.map((t) => (
              <option key={t} value={t}>
                {TARGET_PLURALS[t]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="assign-rate" className="mb-1 block text-sm font-medium">
            Rate
          </label>
          <select
            id="assign-rate"
            className={inputClass}
            value={draft.taxRateId}
            onChange={(event) => setDraft({ ...draft, taxRateId: event.target.value })}
          >
            <option value="">All rates</option>
            {(rates.data ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="assign-on" className="mb-1 block text-sm font-medium">
            In effect on
          </label>
          <input
            id="assign-on"
            type="date"
            className={inputClass}
            value={draft.activeOn}
            onChange={(event) => setDraft({ ...draft, activeOn: event.target.value })}
          />
        </div>
        <Button type="submit" variant="secondary" size="sm" className="min-h-11">
          Apply filters
        </Button>
      </form>
      {rows.isPending ? (
        <Skeleton className="h-64" />
      ) : rows.isError ? (
        <ErrorState error={rows.error} onRetry={() => void rows.refetch()} />
      ) : rows.data.items.length === 0 ? (
        <EmptyState
          title={Object.keys(query).length > 1 ? 'No assignments match' : 'No assignments yet'}
        >
          Products without an assignment use their category&apos;s; checkout is blocked for products
          with neither.
        </EmptyState>
      ) : (
        <>
          <TableWrap label="Tax assignments">
            <thead>
              <tr>
                <th className={th}>Applies to</th>
                <th className={th}>HSN</th>
                <th className={th}>Rate</th>
                <th className={th}>Dates</th>
                <th className={th}>Status</th>
                <th className={th}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.data.items.map((row) => {
                const state = assignmentState(row, today);
                const name = row.targetName ?? row.targetId ?? 'Unknown';
                return (
                  <tr key={row.id}>
                    <td className={td}>
                      <span className="font-semibold">{name}</span>
                      <div className="text-ink-600">{TARGET_LABELS[row.targetType]}</div>
                    </td>
                    <td className={`${td} tabular-nums`}>{row.hsnCode ?? '—'}</td>
                    <td className={td}>
                      {row.taxRate.name} ({formatPercent(row.taxRate.ratePercent)})
                      {row.taxRate.status === 'INACTIVE' && (
                        <Badge tone="warn" className="ml-2">
                          Inactive rate
                        </Badge>
                      )}
                    </td>
                    <td className={td}>
                      {formatIstDate(row.effectiveFrom)} –{' '}
                      {row.effectiveTo === null ? 'no end date' : formatIstDate(row.effectiveTo)}
                    </td>
                    <td className={td}>
                      <Badge tone={STATE_BADGE[state].tone}>{STATE_BADGE[state].label}</Badge>
                    </td>
                    <td className={`${td} whitespace-nowrap text-right`}>
                      {canUpdate && state !== 'ENDED' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Edit assignment for ${name}`}
                          onClick={() => startEditing(row)}
                        >
                          Edit
                        </Button>
                      )}
                      {canDelete && state === 'SCHEDULED' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete assignment for ${name}`}
                          onClick={() => {
                            setNotice(null);
                            setRemoving(row);
                          }}
                        >
                          Delete
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
          <Pagination page={page} totalPages={rows.data.meta?.totalPages ?? 1} hrefFor={hrefFor} />
        </>
      )}
      {removing !== null && (
        <ConfirmDialog
          title="Delete this assignment?"
          consequences={[
            `${removing.targetName ?? 'The target'} will not get ${removing.taxRate.name} from ${formatIstDate(removing.effectiveFrom)}.`,
            'Only an assignment that has not started can be deleted; end-date the others.',
          ]}
          confirmLabel="Delete assignment"
          danger
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await withReauth(() => deleteAssignment(removing.id));
            setNotice('Assignment deleted.');
            void refresh();
          }}
        />
      )}
    </>
  );
}

/** Loads the HSN codes and active rates first, so the selects show the saved choice. */
function AssignmentEditor(props: {
  assignment: TaxAssignment | null;
  today: string;
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const rates = useQuery({
    queryKey: taxKeys.rateOptions(),
    queryFn: ({ signal }) => listActiveRates(signal),
    staleTime: STALE.list,
  });
  const codes = useQuery({
    queryKey: taxKeys.hsnOptions(),
    queryFn: async ({ signal }) => (await listHsnCodes({ page: 1, limit: 100 }, signal)).items,
    staleTime: STALE.list,
  });
  if (rates.isPending || codes.isPending) return <Skeleton className="mb-6 h-96 max-w-2xl" />;
  if (rates.isError || codes.isError) {
    return (
      <ErrorState
        error={rates.error ?? codes.error}
        onRetry={() => {
          void rates.refetch();
          void codes.refetch();
        }}
      />
    );
  }
  return <AssignmentForm {...props} rates={rates.data} codes={codes.data} />;
}

function AssignmentForm({
  assignment,
  today,
  rates,
  codes,
  onCancel,
  onSaved,
}: {
  assignment: TaxAssignment | null;
  today: string;
  rates: TaxRate[];
  codes: HsnCode[];
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const withReauth = useReauth();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const creating = assignment === null;
  // Once started, only the end date may change (TAX_AND_GST_WORKFLOWS §21).
  const started = !creating && assignment.effectiveFrom <= today;
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<AssignmentValues>({
    resolver: zodResolver(assignmentSchema),
    defaultValues: {
      targetType: assignment?.targetType ?? 'PRODUCT',
      targetId: assignment?.targetId ?? '',
      hsnCodeId: assignment?.hsnCodeId ?? '',
      taxRateId: assignment?.taxRate.id ?? '',
      effectiveFrom: assignment?.effectiveFrom ?? today,
      effectiveTo: assignment?.effectiveTo ?? '',
    },
  });
  const targetType = useWatch({ control, name: 'targetType' });

  // Keep the saved rate selectable even when it is no longer active.
  const rateOptions = rates.map((r) => ({
    id: r.id,
    label: `${r.name} (${formatPercent(r.ratePercent)})`,
  }));
  if (assignment !== null && !rateOptions.some((o) => o.id === assignment.taxRate.id)) {
    rateOptions.unshift({
      id: assignment.taxRate.id,
      label: `${assignment.taxRate.name} (${formatPercent(assignment.taxRate.ratePercent)}) · inactive`,
    });
  }
  const codeOptions = codes.map((c) => ({
    id: c.id,
    label: c.description === null ? c.hsnCode : `${c.hsnCode} · ${c.description}`,
  }));
  if (assignment?.hsnCodeId != null && !codeOptions.some((o) => o.id === assignment.hsnCodeId)) {
    codeOptions.unshift({ id: assignment.hsnCodeId, label: assignment.hsnCode ?? 'Current code' });
  }

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const effectiveTo = values.effectiveTo === '' ? null : values.effectiveTo;
    try {
      if (creating) {
        await withReauth(() =>
          createAssignment({
            targetType: values.targetType,
            targetId: values.targetId,
            hsnCodeId: values.hsnCodeId,
            taxRateId: values.taxRateId,
            effectiveFrom: values.effectiveFrom,
            ...(effectiveTo !== null ? { effectiveTo } : {}),
          }),
        );
        onSaved('Assignment created.');
        return;
      }
      const body = {
        ...(!started && dirtyFields.hsnCodeId === true ? { hsnCodeId: values.hsnCodeId } : {}),
        ...(!started && dirtyFields.taxRateId === true ? { taxRateId: values.taxRateId } : {}),
        ...(!started && dirtyFields.effectiveFrom === true
          ? { effectiveFrom: values.effectiveFrom }
          : {}),
        ...(dirtyFields.effectiveTo === true ? { effectiveTo } : {}),
      };
      if (Object.keys(body).length === 0) {
        setProblem({ message: 'Nothing has changed.', requestId: null });
        return;
      }
      await withReauth(() => updateAssignment(assignment.id, body));
      onSaved('Assignment saved.');
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(
        applyApiError(error, setError, [
          'targetType',
          'targetId',
          'hsnCodeId',
          'taxRateId',
          'effectiveFrom',
          'effectiveTo',
        ]),
      );
    }
  });

  const title = creating
    ? 'New assignment'
    : `Edit assignment for ${assignment.targetName ?? TARGET_LABELS[assignment.targetType].toLowerCase()}`;

  return (
    <Card title={title} className="mb-6 max-w-2xl">
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormAlert problem={problem} />
        {started && (
          <FormAlert tone="info">
            This assignment has started, so only its end date can change. To change the rate, end it
            and create a new one.
          </FormAlert>
        )}
        {creating ? (
          <>
            <SelectField
              label="Applies to"
              required
              error={errors.targetType?.message}
              {...register('targetType', {
                onChange: () => setValue('targetId', '', { shouldValidate: false }),
              })}
            >
              {TARGET_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TARGET_LABELS[t]}
                </option>
              ))}
            </SelectField>
            <TargetPicker
              key={targetType}
              type={targetType}
              field={register('targetId')}
              error={errors.targetId?.message}
            />
          </>
        ) : (
          <p className="text-sm">
            <span className="text-ink-600">{TARGET_LABELS[assignment.targetType]}:</span>{' '}
            {assignment.targetName ?? assignment.targetId}
          </p>
        )}
        <fieldset disabled={started} className="space-y-4">
          <SelectField
            label="HSN code"
            required
            error={errors.hsnCodeId?.message}
            {...register('hsnCodeId')}
          >
            <option value="">
              {codeOptions.length === 0 ? 'Add an HSN code first' : 'Choose an HSN code'}
            </option>
            {codeOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Tax rate"
            required
            error={errors.taxRateId?.message}
            {...register('taxRateId')}
          >
            <option value="">
              {rateOptions.length === 0 ? 'Add a rate first' : 'Choose a rate'}
            </option>
            {rateOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Starts on"
            type="date"
            required
            error={errors.effectiveFrom?.message}
            {...register('effectiveFrom')}
          />
        </fieldset>
        <TextField
          label="Ends on"
          type="date"
          hint="Leave empty for no end date."
          error={errors.effectiveTo?.message}
          {...register('effectiveTo')}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : creating ? 'Create assignment' : 'Save assignment'}
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}
