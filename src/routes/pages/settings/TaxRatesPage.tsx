import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { useSearchParams } from 'react-router';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { LargerScreenNotice } from '@/features/staff';
import {
  createRate,
  deleteRate,
  formatPercent as percent,
  listRates,
  rateSchema,
  TAX_STATUSES,
  taxKeys,
  TaxTabs,
  updateRate,
  type RateValues,
  type TaxRate,
  type TaxStatus,
} from '@/features/tax';
import { STALE } from '@/lib/apiClient';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

const inputClass =
  'h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

const STATUS_LABEL: Record<TaxStatus, string> = { ACTIVE: 'Active', INACTIVE: 'Inactive' };

/** `/tax/rates` — GST rates; search, status and page live in the address. */
export function TaxRatesPage() {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const canCreate = usePermission('tax.create');
  const canUpdate = usePermission('tax.update');
  const canDelete = usePermission('tax.delete');
  const page = Math.max(1, Number(params.get('page')) || 1);
  const q = params.get('q') ?? '';
  const status = TAX_STATUSES.find((s) => s === params.get('status'));
  const [search, setSearch] = useState(q);
  const [editing, setEditing] = useState<TaxRate | 'new' | null>(null);
  const [removing, setRemoving] = useState<TaxRate | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const query = { page, ...(q !== '' ? { q } : {}), ...(status !== undefined ? { status } : {}) };
  const rates = useQuery({
    queryKey: taxKeys.rateList(query),
    queryFn: ({ signal }) => listRates(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === '') next.delete(key);
      else next.set(key, value);
    }
    next.delete('page');
    setParams(next);
  };
  const hrefFor = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('page');
    else next.set('page', String(n));
    const text = next.toString();
    return text === '' ? '/tax/rates' : `/tax/rates?${text}`;
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: taxKeys.all() });

  return (
    <>
      <PageHeader
        title="GST & tax"
        actions={
          canCreate && editing === null ? (
            <Button
              size="sm"
              onClick={() => {
                setNotice(null);
                setEditing('new');
              }}
            >
              New rate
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
        <RateForm
          key={editing === 'new' ? 'new' : editing.id}
          rate={editing === 'new' ? null : editing}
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
        aria-label="Filter rates"
        className="mb-4 flex flex-wrap items-end gap-3"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          update({ q: search.trim() });
        }}
      >
        <div>
          <label htmlFor="rate-search" className="mb-1 block text-sm font-medium">
            Search
          </label>
          <input
            id="rate-search"
            type="search"
            className={inputClass}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Button type="submit" variant="secondary" size="sm" className="min-h-11">
          Search
        </Button>
        <div>
          <label htmlFor="rate-status" className="mb-1 block text-sm font-medium">
            Status
          </label>
          <select
            id="rate-status"
            className={inputClass}
            value={status ?? ''}
            onChange={(event) => update({ status: event.target.value })}
          >
            <option value="">All</option>
            {TAX_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
      </form>
      {rates.isPending ? (
        <Skeleton className="h-64" />
      ) : rates.isError ? (
        <ErrorState error={rates.error} onRetry={() => void rates.refetch()} />
      ) : rates.data.items.length === 0 ? (
        <EmptyState
          title={q !== '' || status !== undefined ? 'No rates match' : 'No tax rates yet'}
        />
      ) : (
        <>
          <TableWrap label="Tax rates">
            <thead>
              <tr>
                <th className={th}>Name</th>
                <th className={th}>Rate</th>
                <th className={th}>Split</th>
                <th className={th}>Status</th>
                <th className={th}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rates.data.items.map((rate) => (
                <tr key={rate.id}>
                  <td className={`${td} font-semibold`}>{rate.name}</td>
                  <td className={td}>{percent(rate.ratePercent)}</td>
                  <td className={`${td} text-ink-600`}>
                    Within state: CGST {percent(rate.components.cgst)} + SGST{' '}
                    {percent(rate.components.sgst)}
                    <br />
                    Other states: IGST {percent(rate.components.igst)}
                  </td>
                  <td className={td}>
                    <Badge tone={rate.isActive ? 'ok' : 'muted'}>{STATUS_LABEL[rate.status]}</Badge>
                  </td>
                  <td className={`${td} whitespace-nowrap text-right`}>
                    {canUpdate && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Edit ${rate.name}`}
                        onClick={() => {
                          setNotice(null);
                          setEditing(rate);
                        }}
                      >
                        Edit
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Delete ${rate.name}`}
                        onClick={() => {
                          setNotice(null);
                          setRemoving(rate);
                        }}
                      >
                        Delete
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination page={page} totalPages={rates.data.meta?.totalPages ?? 1} hrefFor={hrefFor} />
        </>
      )}
      {removing !== null && (
        <ConfirmDialog
          title={`Delete the rate ${removing.name}?`}
          consequences={[
            'A rate used by HSN codes, assignments or past orders cannot be deleted. Set it inactive instead.',
            'The change is kept in the audit log.',
          ]}
          confirmLabel="Delete rate"
          danger
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await withReauth(() => deleteRate(removing.id));
            setNotice(`${removing.name} deleted.`);
            if (editing !== null && editing !== 'new' && editing.id === removing.id)
              setEditing(null);
            void refresh();
          }}
        />
      )}
    </>
  );
}

function RateForm({
  rate,
  onCancel,
  onSaved,
}: {
  rate: TaxRate | null;
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const withReauth = useReauth();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const creating = rate === null;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<RateValues>({
    resolver: zodResolver(rateSchema),
    defaultValues: {
      name: rate?.name ?? '',
      ratePercent: rate === null ? '' : String(Number(rate.ratePercent)),
      status: rate?.status ?? 'ACTIVE',
    },
  });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      if (creating) {
        const created = await withReauth(() =>
          createRate({ ...values, ratePercent: Number(values.ratePercent).toFixed(2) }),
        );
        onSaved(`${created.name} created.`);
        return;
      }
      const body = {
        ...(dirtyFields.name === true ? { name: values.name } : {}),
        ...(dirtyFields.ratePercent === true &&
        Number(values.ratePercent) !== Number(rate.ratePercent)
          ? { ratePercent: Number(values.ratePercent).toFixed(2) }
          : {}),
        ...(dirtyFields.status === true ? { status: values.status } : {}),
      };
      if (Object.keys(body).length === 0) {
        setProblem({ message: 'Nothing has changed.', requestId: null });
        return;
      }
      const saved = await withReauth(() => updateRate(rate.id, body));
      onSaved(`${saved.name} saved.`);
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, ['name', 'ratePercent', 'status']));
    }
  });

  return (
    <Card title={creating ? 'New tax rate' : `Edit ${rate.name}`} className="mb-6 max-w-2xl">
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormAlert problem={problem} />
        <TextField
          label="Name"
          required
          hint="For example GST 3%."
          error={errors.name?.message}
          {...register('name')}
        />
        <TextField
          label="Rate (%)"
          required
          inputMode="decimal"
          hint="Within the state CGST and SGST are half each; to other states IGST is the full rate. A rate already used cannot change: create a new one."
          error={errors.ratePercent?.message}
          {...register('ratePercent')}
        />
        <SelectField label="Status" required error={errors.status?.message} {...register('status')}>
          {TAX_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </SelectField>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : creating ? 'Create rate' : 'Save rate'}
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}
