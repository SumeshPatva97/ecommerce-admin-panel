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
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { LargerScreenNotice } from '@/features/staff';
import {
  createHsnCode,
  deleteHsnCode,
  formatPercent,
  hsnSchema,
  listActiveRates,
  listHsnCodes,
  taxKeys,
  TaxTabs,
  updateHsnCode,
  type HsnBody,
  type HsnCode,
  type HsnValues,
} from '@/features/tax';
import { STALE } from '@/lib/apiClient';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

const inputClass =
  'h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

/** `/tax/hsn-codes` — the HSN master; search and page live in the address. */
export function HsnCodesPage() {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const canCreate = usePermission('tax.create');
  const canUpdate = usePermission('tax.update');
  const canDelete = usePermission('tax.delete');
  const page = Math.max(1, Number(params.get('page')) || 1);
  const q = params.get('q') ?? '';
  const [search, setSearch] = useState(q);
  const [editing, setEditing] = useState<HsnCode | 'new' | null>(null);
  const [removing, setRemoving] = useState<HsnCode | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const query = { page, ...(q !== '' ? { q } : {}) };
  const codes = useQuery({
    queryKey: taxKeys.hsnList(query),
    queryFn: ({ signal }) => listHsnCodes(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  const hrefFor = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('page');
    else next.set('page', String(n));
    const text = next.toString();
    return text === '' ? '/tax/hsn-codes' : `/tax/hsn-codes?${text}`;
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: taxKeys.hsn() });
  const startEditing = (value: HsnCode | 'new') => {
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
              New HSN code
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
        <HsnForm
          key={editing === 'new' ? 'new' : editing.id}
          code={editing === 'new' ? null : editing}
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
        aria-label="Filter HSN codes"
        className="mb-4 flex flex-wrap items-end gap-3"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          const next = new URLSearchParams();
          if (search.trim() !== '') next.set('q', search.trim());
          setParams(next);
        }}
      >
        <div>
          <label htmlFor="hsn-search" className="mb-1 block text-sm font-medium">
            Search code or description
          </label>
          <input
            id="hsn-search"
            type="search"
            className={inputClass}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Button type="submit" variant="secondary" size="sm" className="min-h-11">
          Search
        </Button>
      </form>
      {codes.isPending ? (
        <Skeleton className="h-64" />
      ) : codes.isError ? (
        <ErrorState error={codes.error} onRetry={() => void codes.refetch()} />
      ) : codes.data.items.length === 0 ? (
        <EmptyState title={q !== '' ? 'No HSN codes match' : 'No HSN codes yet'} />
      ) : (
        <>
          <TableWrap label="HSN codes">
            <thead>
              <tr>
                <th className={th}>HSN code</th>
                <th className={th}>Description</th>
                <th className={th}>Default rate</th>
                <th className={th}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {codes.data.items.map((code) => (
                <tr key={code.id}>
                  <td className={`${td} font-semibold tabular-nums`}>{code.hsnCode}</td>
                  <td className={td}>{code.description ?? '—'}</td>
                  <td className={td}>
                    {code.defaultTaxRate === null
                      ? '—'
                      : `${code.defaultTaxRate.name} (${formatPercent(code.defaultTaxRate.ratePercent)})`}
                  </td>
                  <td className={`${td} whitespace-nowrap text-right`}>
                    {canUpdate && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Edit HSN ${code.hsnCode}`}
                        onClick={() => startEditing(code)}
                      >
                        Edit
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Delete HSN ${code.hsnCode}`}
                        onClick={() => {
                          setNotice(null);
                          setRemoving(code);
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
          <Pagination page={page} totalPages={codes.data.meta?.totalPages ?? 1} hrefFor={hrefFor} />
        </>
      )}
      {removing !== null && (
        <ConfirmDialog
          title={`Delete HSN ${removing.hsnCode}?`}
          consequences={[
            'A code used by products or assignments cannot be deleted.',
            'The change is kept in the audit log.',
          ]}
          confirmLabel="Delete HSN code"
          danger
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await withReauth(() => deleteHsnCode(removing.id));
            setNotice(`HSN ${removing.hsnCode} deleted.`);
            void refresh();
          }}
        />
      )}
    </>
  );
}

function HsnForm({
  code,
  onCancel,
  onSaved,
}: {
  code: HsnCode | null;
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const withReauth = useReauth();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const creating = code === null;
  const rates = useQuery({
    queryKey: taxKeys.rateOptions(),
    queryFn: ({ signal }) => listActiveRates(signal),
    staleTime: STALE.list,
  });
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<HsnValues>({
    resolver: zodResolver(hsnSchema),
    defaultValues: {
      hsnCode: code?.hsnCode ?? '',
      description: code?.description ?? '',
      defaultTaxRateId: code?.defaultTaxRateId ?? '',
    },
  });

  // The current default may be inactive: keep it selectable so the form does not lose it.
  const current = code?.defaultTaxRate ?? null;
  const options = [
    ...(rates.data ?? []).map((r) => ({
      id: r.id,
      label: `${r.name} (${formatPercent(r.ratePercent)})`,
    })),
  ];
  if (current !== null && !options.some((o) => o.id === current.id)) {
    options.unshift({
      id: current.id,
      label: `${current.name} (${formatPercent(current.ratePercent)}) · inactive`,
    });
  }

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const description = values.description === '' ? null : values.description;
    const defaultTaxRateId = values.defaultTaxRateId === '' ? null : values.defaultTaxRateId;
    try {
      if (creating) {
        const created = await withReauth(() =>
          createHsnCode({
            hsnCode: values.hsnCode,
            ...(description !== null ? { description } : {}),
            ...(defaultTaxRateId !== null ? { defaultTaxRateId } : {}),
          }),
        );
        onSaved(`HSN ${created.hsnCode} created.`);
        return;
      }
      const body: HsnBody = {
        ...(dirtyFields.hsnCode === true ? { hsnCode: values.hsnCode } : {}),
        ...(dirtyFields.description === true ? { description } : {}),
        ...(dirtyFields.defaultTaxRateId === true ? { defaultTaxRateId } : {}),
      };
      if (Object.keys(body).length === 0) {
        setProblem({ message: 'Nothing has changed.', requestId: null });
        return;
      }
      const saved = await withReauth(() => updateHsnCode(code.id, body));
      onSaved(`HSN ${saved.hsnCode} saved.`);
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, ['hsnCode', 'description', 'defaultTaxRateId']));
    }
  });

  return (
    <Card title={creating ? 'New HSN code' : `Edit HSN ${code.hsnCode}`} className="mb-6 max-w-2xl">
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormAlert problem={problem} />
        <TextField
          label="HSN code"
          required
          inputMode="numeric"
          hint="4 to 8 digits. A code in use cannot change."
          error={errors.hsnCode?.message}
          {...register('hsnCode')}
        />
        <TextField
          label="Description"
          error={errors.description?.message}
          {...register('description')}
        />
        <SelectField
          label="Default rate"
          error={errors.defaultTaxRateId?.message}
          {...register('defaultTaxRateId')}
        >
          <option value="">{rates.isPending ? 'Loading rates…' : 'No default'}</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </SelectField>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : creating ? 'Create HSN code' : 'Save HSN code'}
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}
