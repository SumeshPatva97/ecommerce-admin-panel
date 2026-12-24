import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { Card, TableWrap, td, th } from '@/components/admin/Layout';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CheckboxField, SelectField, TextField } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { applyApiError, toProblem, type FormProblem } from '@/lib/forms';
import { formatINR } from '@/lib/money';
import { usePermission } from '@/lib/permissions';

import { commitVariants, previewVariants } from '../api';
import { axesOf } from '../format';
import { useAttributeOptions, useAttributeValues, useProductCache } from '../hooks';
import { generateSchema, textOrNull, type GenerateOutput, type GenerateValues } from '../schemas';
import type { AdminProduct, GenerateBody, GeneratePreview, PreviewCombination } from '../types';
import type { Notice } from './ProductBits';

const MAX_AXES = 3;
const MAX_COMBINATIONS = 100;

const DEFAULTS: GenerateValues = {
  mrp: '',
  sellingPrice: '',
  compareAtPrice: '',
  costPrice: '',
  weightGrams: '',
  status: 'ACTIVE',
  skuBase: '',
  skuPattern: '',
};

const ALIASES = {
  'defaults.mrp': 'mrp',
  'defaults.sellingPrice': 'sellingPrice',
  'defaults.compareAtPrice': 'compareAtPrice',
  'defaults.costPrice': 'costPrice',
  'defaults.weightGrams': 'weightGrams',
} as const;

const STATUS_TEXT: Record<PreviewCombination['status'], string> = {
  NEW: 'New',
  EXISTS: 'Exists',
  EXISTS_DELETED: 'Deleted earlier',
};

type Override = { sku: string; skip: boolean };

/**
 * Variant generator (`POST /products/:id/variants/generate?mode=preview|commit`): pick options and
 * values, preview every combination with its proposed SKU, adjust SKUs or skip rows, then create.
 */
export function GenerateVariants({
  product,
  onDone,
}: {
  product: AdminProduct;
  onDone: (notice: Notice) => void;
}) {
  const withReauth = useReauth();
  const cache = useProductCache();
  const attributes = useAttributeOptions();
  const withCost = usePermission('products.update');
  const fixedAxes = axesOf(product);
  const [chosen, setChosen] = useState<string[]>(fixedAxes.map((a) => a.attributeId));
  const [valueIds, setValueIds] = useState<Record<string, string[]>>({});
  const [preview, setPreview] = useState<{ data: GeneratePreview; body: GenerateBody } | null>(
    null,
  );
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [committing, setCommitting] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<GenerateValues, unknown, GenerateOutput>({
    resolver: zodResolver(generateSchema),
    defaultValues: DEFAULTS,
  });

  if (!attributes.allowed) {
    return (
      <Card title="Generate variants">
        <p className="text-sm text-ink-600">
          Generating variants needs permission to view attributes.
        </p>
      </Card>
    );
  }

  const axisChoices = (attributes.data ?? []).filter(
    (a) => a.isVariantAxis && a.status === 'ACTIVE',
  );
  const nameOf = (attributeId: string): string =>
    fixedAxes.find((a) => a.attributeId === attributeId)?.attributeName ??
    attributes.data?.find((a) => a.id === attributeId)?.name ??
    'Option';
  const total = chosen.reduce(
    (n, id) => n * (valueIds[id]?.length ?? 0),
    chosen.length > 0 ? 1 : 0,
  );

  const runPreview = handleSubmit(async (values) => {
    setProblem(null);
    if (chosen.length === 0) {
      setProblem({ message: 'Choose at least one option, such as size.', requestId: null });
      return;
    }
    const missing = chosen.find((id) => (valueIds[id]?.length ?? 0) === 0);
    if (missing !== undefined) {
      setProblem({ message: `Choose at least one ${nameOf(missing)} value.`, requestId: null });
      return;
    }
    if (total > MAX_COMBINATIONS) {
      setProblem({
        message: `That makes ${total} combinations; at most ${MAX_COMBINATIONS} at a time.`,
        requestId: null,
      });
      return;
    }
    const body: GenerateBody = {
      axes: chosen.map((id) => ({ attributeId: id, valueIds: valueIds[id] ?? [] })),
      defaults: {
        mrp: values.mrp,
        sellingPrice: values.sellingPrice,
        compareAtPrice: textOrNull(values.compareAtPrice),
        ...(withCost ? { costPrice: textOrNull(values.costPrice) } : {}),
        weightGrams: textOrNull(values.weightGrams),
        status: values.status,
      },
      ...(values.skuBase !== '' ? { skuBase: values.skuBase } : {}),
      ...(values.skuPattern !== '' ? { skuPattern: values.skuPattern } : {}),
    };
    try {
      const data = await withReauth(() => previewVariants(product.id, body));
      setPreview({ data, body });
      setOverrides(
        Object.fromEntries(
          data.combinations
            .filter((c) => c.status === 'NEW')
            .map((c) => [c.combinationKey, { sku: c.proposedSku ?? '', skip: false }]),
        ),
      );
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(
        applyApiError(
          error,
          setError,
          [
            'mrp',
            'sellingPrice',
            'compareAtPrice',
            'costPrice',
            'weightGrams',
            'skuBase',
            'skuPattern',
          ],
          ALIASES,
        ),
      );
    }
  });

  const commit = async () => {
    if (preview === null) return;
    setProblem(null);
    setCommitting(true);
    const changes = preview.data.combinations.flatMap(
      (c): NonNullable<GenerateBody['overrides']> => {
        const o = overrides[c.combinationKey];
        if (c.status !== 'NEW' || o === undefined) return [];
        const sku = o.sku.trim().toUpperCase();
        if (o.skip) return [{ combinationKey: c.combinationKey, skip: true as const }];
        if (sku !== '' && sku !== c.proposedSku) return [{ combinationKey: c.combinationKey, sku }];
        return [];
      },
    );
    try {
      const result = await withReauth(() =>
        commitVariants(product.id, {
          ...preview.body,
          previewToken: preview.data.previewToken,
          ...(changes.length > 0 ? { overrides: changes } : {}),
        }),
      );
      await cache.refresh(product.id);
      setPreview(null);
      setValueIds({});
      const created = result.created.length;
      onDone({
        tone: 'success',
        text: `${created} ${created === 1 ? 'variant' : 'variants'} created.${result.warnings
          .map((w) => ` ${w.message}`)
          .join('')}`,
      });
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) setProblem(toProblem(error));
    } finally {
      setCommitting(false);
    }
  };

  const toCreate = preview?.data.combinations.filter(
    (c) => c.status === 'NEW' && overrides[c.combinationKey]?.skip !== true,
  ).length;

  return (
    <Card title="Generate variants">
      <FormAlert problem={problem} className="mb-4" />
      <form onSubmit={runPreview} noValidate className="space-y-5">
        <fieldset disabled={preview !== null} className="space-y-5">
          <legend className="sr-only">Options and defaults</legend>
          {fixedAxes.length > 0 ? (
            <p className="text-sm text-ink-600">
              Options of this product: {fixedAxes.map((a) => a.attributeName).join(', ')}. Pick the
              values to add; existing combinations are skipped.
            </p>
          ) : attributes.isPending ? (
            <Skeleton className="h-10" />
          ) : attributes.isError ? (
            <ErrorState error={attributes.error} onRetry={() => void attributes.refetch()} />
          ) : axisChoices.length === 0 ? (
            <p className="text-sm text-ink-600">
              No attribute is marked as a variant option yet. Mark one (for example Size) under
              Catalog › Attributes first.
            </p>
          ) : (
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Options (up to {MAX_AXES})</legend>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {axisChoices.map((a) => (
                  <CheckboxField
                    key={a.id}
                    label={a.name}
                    checked={chosen.includes(a.id)}
                    disabled={!chosen.includes(a.id) && chosen.length >= MAX_AXES}
                    onChange={(event) =>
                      setChosen((ids) =>
                        event.target.checked ? [...ids, a.id] : ids.filter((id) => id !== a.id),
                      )
                    }
                  />
                ))}
              </div>
            </fieldset>
          )}

          {chosen.map((attributeId) => (
            <AxisValues
              key={attributeId}
              attributeId={attributeId}
              name={nameOf(attributeId)}
              selected={valueIds[attributeId] ?? []}
              onChange={(ids) => setValueIds((all) => ({ ...all, [attributeId]: ids }))}
            />
          ))}
          {total > 0 && (
            <p className="text-sm" aria-live="polite">
              {total} {total === 1 ? 'combination' : 'combinations'}
            </p>
          )}

          <div className="grid gap-4 md:grid-cols-3">
            <TextField
              label="MRP (₹)"
              required
              inputMode="decimal"
              error={errors.mrp?.message}
              {...register('mrp')}
            />
            <TextField
              label="Selling price (₹)"
              required
              inputMode="decimal"
              error={errors.sellingPrice?.message}
              {...register('sellingPrice')}
            />
            <TextField
              label="Compare-at price (₹)"
              inputMode="decimal"
              error={errors.compareAtPrice?.message}
              {...register('compareAtPrice')}
            />
            {withCost && (
              <TextField
                label="Cost price (₹)"
                inputMode="decimal"
                error={errors.costPrice?.message}
                {...register('costPrice')}
              />
            )}
            <TextField
              label="Weight (grams)"
              inputMode="decimal"
              error={errors.weightGrams?.message}
              {...register('weightGrams')}
            />
            <SelectField label="Status of new variants" required {...register('status')}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </SelectField>
            <TextField
              label="SKU start"
              maxLength={16}
              autoCapitalize="characters"
              hint="For example KJH-01. Used for {BASE}."
              error={errors.skuBase?.message}
              {...register('skuBase')}
            />
            <TextField
              label="SKU pattern"
              maxLength={100}
              placeholder="{BASE}-{axis1}-{axis2}"
              hint="Empty: {BASE} followed by each option's value code."
              error={errors.skuPattern?.message}
              {...register('skuPattern')}
            />
          </div>
        </fieldset>
        {preview === null && (
          <Button type="submit" size="sm" disabled={isSubmitting}>
            {isSubmitting ? 'Working…' : 'Preview'}
          </Button>
        )}
      </form>

      {preview !== null && (
        <div className="mt-6 space-y-4">
          <p className="text-sm" aria-live="polite">
            {preview.data.totalCombinations} combinations: {preview.data.toCreate} new,{' '}
            {preview.data.existing} already there
            {preview.data.conflicts > 0 && `, ${preview.data.conflicts} with a SKU problem`}.
          </p>
          {preview.data.maxVariantsExceeded && (
            <FormAlert>This would pass the limit of 200 variants per product.</FormAlert>
          )}
          <TableWrap label="Preview of variants">
            <thead>
              <tr>
                <th className={th}>Combination</th>
                <th className={th}>Status</th>
                <th className={th}>SKU</th>
                <th className={th}>Price</th>
                <th className={th}>Skip</th>
              </tr>
            </thead>
            <tbody>
              {preview.data.combinations.map((c) => {
                const o = overrides[c.combinationKey];
                const set = (change: Partial<Override>) =>
                  setOverrides((all) => ({
                    ...all,
                    [c.combinationKey]: { sku: o?.sku ?? '', skip: o?.skip ?? false, ...change },
                  }));
                const edited = o !== undefined && o.sku.trim().toUpperCase() !== c.proposedSku;
                const issue =
                  c.status !== 'NEW' || edited
                    ? null
                    : c.skuValid === false
                      ? 'Not a valid SKU; change it.'
                      : c.skuConflict !== undefined
                        ? `Used by “${c.skuConflict.productName}”; change it.`
                        : c.skuAvailable === false
                          ? 'Repeated in this list; change it.'
                          : null;
                return (
                  <tr key={c.combinationKey}>
                    <td className={td}>{c.label}</td>
                    <td className={td}>
                      <Badge tone={c.status === 'NEW' ? 'info' : 'muted'}>
                        {STATUS_TEXT[c.status]}
                      </Badge>
                    </td>
                    <td className={td}>
                      {c.status === 'NEW' && o !== undefined ? (
                        <>
                          <input
                            aria-label={`SKU for ${c.label}`}
                            value={o.sku}
                            maxLength={32}
                            disabled={o.skip}
                            aria-invalid={issue !== null ? true : undefined}
                            onChange={(event) => set({ sku: event.target.value })}
                            className="h-10 w-48 rounded-sm border border-line-400 bg-white px-2 font-mono text-sm uppercase"
                          />
                          {issue !== null && (
                            <p className="mt-1 text-[13px] text-danger-600">{issue}</p>
                          )}
                        </>
                      ) : (
                        <span className="font-mono">{c.sku ?? '—'}</span>
                      )}
                    </td>
                    <td className={td}>
                      {c.sellingPrice !== undefined ? formatINR(c.sellingPrice) : '—'}
                    </td>
                    <td className={td}>
                      {c.status === 'NEW' && o !== undefined && (
                        <input
                          type="checkbox"
                          aria-label={`Skip ${c.label}`}
                          checked={o.skip}
                          onChange={(event) => set({ skip: event.target.checked })}
                          className="h-5 w-5 accent-wine-700"
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
          <div className="flex flex-wrap gap-3">
            <Button size="sm" disabled={committing || toCreate === 0} onClick={() => void commit()}>
              {committing
                ? 'Creating…'
                : `Create ${toCreate} ${toCreate === 1 ? 'variant' : 'variants'}`}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={committing}
              onClick={() => {
                setPreview(null);
                setProblem(null);
              }}
            >
              Change options
            </Button>
          </div>
          <p className="text-sm text-ink-600">
            The preview is valid for a few minutes. Opening stock is added later in Inventory.
          </p>
        </div>
      )}
    </Card>
  );
}

function AxisValues({
  attributeId,
  name,
  selected,
  onChange,
}: {
  attributeId: string;
  name: string;
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const values = useAttributeValues(attributeId);
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{name} values</legend>
      {values.isPending ? (
        <Skeleton className="h-8" />
      ) : values.isError ? (
        <ErrorState error={values.error} onRetry={() => void values.refetch()} />
      ) : (
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {values.data
            .filter((v) => v.status === 'ACTIVE')
            .map((v) => (
              <CheckboxField
                key={v.id}
                label={v.value}
                checked={selected.includes(v.id)}
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...selected, v.id]
                      : selected.filter((id) => id !== v.id),
                  )
                }
              />
            ))}
        </div>
      )}
    </fieldset>
  );
}
