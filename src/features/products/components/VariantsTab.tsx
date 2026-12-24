import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState, type ReactNode } from 'react';
import { useForm, type Path, type UseFormSetError } from 'react-hook-form';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Card, TableWrap, td, th } from '@/components/admin/Layout';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { formatINR } from '@/lib/money';
import { usePermission } from '@/lib/permissions';

import { addVariant, deleteVariant, updateVariant } from '../api';
import { axesOf } from '../format';
import { useAttributeValues, useProductCache } from '../hooks';
import { useSaveProblem } from '../saving';
import {
  changedVariantFields,
  toVariantBody,
  variantSchema,
  type VariantOutput,
  type VariantValues,
} from '../schemas';
import type { AdminProduct, AdminVariant } from '../types';
import { GenerateVariants } from './GenerateVariants';
import type { Notice } from './ProductBits';

const VARIANT_FIELDS = [
  'sku',
  'barcode',
  'mrp',
  'sellingPrice',
  'compareAtPrice',
  'costPrice',
  'weightGrams',
  'lengthMm',
  'widthMm',
  'heightMm',
  'status',
] as const satisfies readonly Path<VariantValues>[];

const EMPTY_VARIANT: VariantValues = {
  sku: '',
  barcode: '',
  mrp: '',
  sellingPrice: '',
  compareAtPrice: '',
  costPrice: '',
  weightGrams: '',
  lengthMm: '',
  widthMm: '',
  heightMm: '',
  status: 'ACTIVE',
};

const dim = (n: number | null): string => (n === null ? '' : String(n));

const valuesOf = (v: AdminVariant): VariantValues => ({
  sku: v.sku,
  barcode: v.barcode ?? '',
  mrp: v.mrp,
  sellingPrice: v.sellingPrice,
  compareAtPrice: v.compareAtPrice ?? '',
  costPrice: v.costPrice ?? '',
  weightGrams: v.weightGrams ?? '',
  lengthMm: dim(v.dimensionsMm.length),
  widthMm: dim(v.dimensionsMm.width),
  heightMm: dim(v.dimensionsMm.height),
  status: v.status,
});

/** The variant as stored, in the shape of `toVariantBody`, to find what the form changed. */
const savedBody = (v: AdminVariant, withCost: boolean): ReturnType<typeof toVariantBody> => ({
  sku: v.sku,
  barcode: v.barcode,
  mrp: v.mrp,
  sellingPrice: v.sellingPrice,
  compareAtPrice: v.compareAtPrice,
  ...(withCost ? { costPrice: v.costPrice ?? null } : {}),
  weightGrams: v.weightGrams,
  lengthMm: v.dimensionsMm.length,
  widthMm: v.dimensionsMm.width,
  heightMm: v.dimensionsMm.height,
  status: v.status,
});

/** Variants tab: the table, edit one variant, add one, generate many (VARIABLE products). */
export function VariantsTab({ product }: { product: AdminProduct }) {
  const canUpdate = usePermission('products.update');
  const canCreate = usePermission('products.create');
  const canDelete = usePermission('products.delete');
  const withReauth = useReauth();
  const cache = useProductCache();
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<AdminVariant | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const variable = product.productType === 'VARIABLE';
  const editingVariant = product.variants.find((v) => v.id === editing);

  return (
    <div className="max-w-6xl space-y-6">
      {notice !== null && <FormAlert tone={notice.tone}>{notice.text}</FormAlert>}
      <Card title={variable ? 'Variants' : 'SKU and price'}>
        {product.variants.length === 0 ? (
          <p className="text-sm text-ink-600">
            No variants yet. Generate them below; a product needs at least one active variant before
            it can be published.
          </p>
        ) : (
          <TableWrap label="Variants">
            <thead>
              <tr>
                <th className={th}>Variant</th>
                <th className={th}>SKU</th>
                <th className={th}>MRP</th>
                <th className={th}>Selling price</th>
                <th className={th}>Available</th>
                <th className={th}>Status</th>
                <th className={th}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {product.variants.map((variant) => (
                <tr key={variant.id}>
                  <td className={td}>
                    <span className="font-semibold">{variant.name}</span>
                    {variant.barcode !== null && (
                      <div className="text-ink-600">Barcode {variant.barcode}</div>
                    )}
                  </td>
                  <td className={`${td} font-mono`}>{variant.sku}</td>
                  <td className={td}>{formatINR(variant.mrp)}</td>
                  <td className={td}>{formatINR(variant.sellingPrice)}</td>
                  <td className={td}>
                    {variant.inventory === null ? '—' : variant.inventory.available}
                  </td>
                  <td className={td}>
                    <Badge tone={variant.status === 'ACTIVE' ? 'ok' : 'muted'}>
                      {variant.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                    </Badge>
                  </td>
                  <td className={`${td} whitespace-nowrap text-right`}>
                    {canUpdate && (
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Edit ${variant.name}`}
                        onClick={() => {
                          setNotice(null);
                          setEditing(variant.id);
                        }}
                      >
                        Edit
                      </Button>
                    )}
                    {canDelete && variable && !variant.isDefault && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="ml-2"
                        aria-label={`Delete ${variant.name}`}
                        onClick={() => setRemoving(variant)}
                      >
                        Delete
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
        <p className="mt-3 text-sm text-ink-600">
          Stock changes only through Inventory (stock in, adjustments); it cannot be typed here.
        </p>
      </Card>

      {editingVariant !== undefined && (
        <EditVariantCard
          key={editingVariant.id}
          product={product}
          variant={editingVariant}
          onDone={(text) => {
            setEditing(null);
            if (text !== null) setNotice({ tone: 'success', text });
          }}
        />
      )}

      {variable && canCreate && <AddVariantCard product={product} onAdded={setNotice} />}
      {variable && canCreate && <GenerateVariants product={product} onDone={setNotice} />}

      {removing !== null && (
        <ConfirmDialog
          title={`Delete ${removing.name}?`}
          consequences={[
            `SKU ${removing.sku} is kept reserved and cannot be used again.`,
            'A variant with orders or stock movements cannot be deleted; make it inactive instead.',
          ]}
          confirmLabel="Delete variant"
          danger
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await withReauth(() => deleteVariant(removing.id));
            if (editing === removing.id) setEditing(null);
            setNotice({ tone: 'success', text: `Variant ${removing.sku} deleted.` });
            await cache.refresh(product.id);
          }}
        />
      )}
    </div>
  );
}

function VariantForm({
  title,
  defaults,
  withCost,
  submitLabel,
  onSubmit,
  onCancel,
  children,
}: {
  title: string;
  defaults: VariantValues;
  withCost: boolean;
  submitLabel: string;
  onSubmit: (
    values: VariantOutput,
    setError: UseFormSetError<VariantValues>,
  ) => Promise<FormProblem | null>;
  onCancel?: () => void;
  children?: ReactNode;
}) {
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<VariantValues, unknown, VariantOutput>({
    resolver: zodResolver(variantSchema),
    defaultValues: defaults,
  });
  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setProblem(await onSubmit(values, setError));
  });
  return (
    <Card title={title}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormAlert problem={problem} />
        {children}
        <div className="grid gap-4 md:grid-cols-3">
          <TextField
            label="SKU"
            required
            maxLength={32}
            autoCapitalize="characters"
            error={errors.sku?.message}
            {...register('sku')}
          />
          <TextField
            label="Barcode"
            maxLength={64}
            error={errors.barcode?.message}
            {...register('barcode')}
          />
          <SelectField label="Status" required {...register('status')}>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </SelectField>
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
          <TextField
            label="Length (mm)"
            inputMode="numeric"
            error={errors.lengthMm?.message}
            {...register('lengthMm')}
          />
          <TextField
            label="Width (mm)"
            inputMode="numeric"
            error={errors.widthMm?.message}
            {...register('widthMm')}
          />
          <TextField
            label="Height (mm)"
            inputMode="numeric"
            error={errors.heightMm?.message}
            {...register('heightMm')}
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" size="sm" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : submitLabel}
          </Button>
          {onCancel !== undefined && (
            <Button variant="secondary" size="sm" onClick={onCancel} disabled={isSubmitting}>
              Cancel
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

function EditVariantCard({
  product,
  variant,
  onDone,
}: {
  product: AdminProduct;
  variant: AdminVariant;
  onDone: (notice: string | null) => void;
}) {
  const withReauth = useReauth();
  const cache = useProductCache();
  const toProblem = useSaveProblem();
  // Cost is in the answer only for staff who may see it (products.update or reports.view).
  const withCost = 'costPrice' in variant;
  const before = valuesOf(variant);

  return (
    <VariantForm
      title={`Edit ${variant.name}`}
      defaults={before}
      withCost={withCost}
      submitLabel="Save variant"
      onCancel={() => onDone(null)}
      onSubmit={async (values, setError) => {
        const changes = changedVariantFields(
          savedBody(variant, withCost),
          toVariantBody(values, withCost),
        );
        if (Object.keys(changes).length === 0) {
          onDone(null);
          return null;
        }
        try {
          await withReauth(() => updateVariant(variant.id, changes, variant.updatedAt));
          await cache.refresh(product.id);
          onDone(`Variant ${values.sku} saved.`);
          return null;
        } catch (error) {
          if (error instanceof ReauthCancelled) return null;
          return toProblem(error, product.id, setError, VARIANT_FIELDS);
        }
      }}
    />
  );
}

/** One more combination by hand; the first variant (or the generator) fixes the options. */
function AddVariantCard({
  product,
  onAdded,
}: {
  product: AdminProduct;
  onAdded: (notice: Notice) => void;
}) {
  const withReauth = useReauth();
  const cache = useProductCache();
  const canAttributes = usePermission('attributes.view');
  const withCost = usePermission('products.update');
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [pickError, setPickError] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const axes = axesOf(product);

  if (axes.length === 0 || !canAttributes) return null;
  if (!open) {
    return (
      <div>
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          Add one variant
        </Button>
      </div>
    );
  }
  return (
    <VariantForm
      key={formKey}
      title="Add a variant"
      defaults={EMPTY_VARIANT}
      withCost={withCost}
      submitLabel="Add variant"
      onCancel={() => setOpen(false)}
      onSubmit={async (values, setError) => {
        const ids = axes.map((axis) => picked[axis.attributeId] ?? '');
        if (ids.some((id) => id === '')) {
          setPickError('Choose a value for every option.');
          return null;
        }
        setPickError(null);
        try {
          const created = await withReauth(() =>
            addVariant(product.id, {
              ...toVariantBody(values, withCost),
              attributeValueIds: ids,
            }),
          );
          await cache.refresh(product.id);
          setPicked({});
          setFormKey((n) => n + 1);
          setOpen(false);
          onAdded({
            tone: 'success',
            text: `Variant ${created.sku} added.${created.warnings.map((w) => ` ${w.message}`).join('')}`,
          });
          return null;
        } catch (error) {
          if (error instanceof ReauthCancelled) return null;
          const problem = applyApiError(error, setError, VARIANT_FIELDS);
          return problem;
        }
      }}
    >
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Options</legend>
        <div className="grid gap-4 md:grid-cols-3">
          {axes.map((axis) => (
            <AxisValueSelect
              key={axis.attributeId}
              attributeId={axis.attributeId}
              label={axis.attributeName}
              value={picked[axis.attributeId] ?? ''}
              onChange={(id) => setPicked((p) => ({ ...p, [axis.attributeId]: id }))}
            />
          ))}
        </div>
        {pickError !== null && (
          <p role="alert" className="mt-1.5 text-[13px] text-danger-600">
            {pickError}
          </p>
        )}
      </fieldset>
    </VariantForm>
  );
}

function AxisValueSelect({
  attributeId,
  label,
  value,
  onChange,
}: {
  attributeId: string;
  label: string;
  value: string;
  onChange: (valueId: string) => void;
}) {
  const id = useId();
  const values = useAttributeValues(attributeId);
  if (values.isError)
    return <ErrorState error={values.error} onRetry={() => void values.refetch()} />;
  if (values.isPending) return <Skeleton className="h-12" />;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-12 w-full rounded-sm border border-line-400 bg-white px-3"
      >
        <option value="">Choose…</option>
        {values.data
          .filter((v) => v.status === 'ACTIVE')
          .map((v) => (
            <option key={v.id} value={v.id}>
              {v.value}
            </option>
          ))}
      </select>
    </div>
  );
}
