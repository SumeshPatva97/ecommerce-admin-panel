import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { Card } from '@/components/admin/Layout';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CheckboxField, SelectField, TextField } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled } from '@/features/auth';
import type { FormProblem } from '@/lib/forms';

import {
  useAttributeOptions,
  useAttributeValues,
  useBrandOptions,
  useCategoryAttributes,
  useCategoryOptions,
  useHsnCodes,
} from '../hooks';
import { useSaveProblem, useSaveProduct } from '../saving';
import {
  basicsSchema,
  categorySchema,
  pricingSchema,
  seoSchema,
  textOrNull,
  type BasicsValues,
  type CategoryValues,
  type PricingValues,
  type SeoValues,
} from '../schemas';
import type { AdminProduct } from '../types';
import { priceRangeText } from '../format';
import { TextAreaField } from './ProductBits';

export type TabProps = { product: AdminProduct; canEdit: boolean };

function SaveBar({ saving, dirty, saved }: { saving: boolean; dirty: boolean; saved: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" size="sm" disabled={saving || !dirty}>
        {saving ? 'Saving…' : 'Save'}
      </Button>
      {saved && !dirty && (
        <p role="status" className="text-sm text-success-800">
          Saved.
        </p>
      )}
    </div>
  );
}

// Basics -----------------------------------------------------------------------------------------

const basicsOf = (p: AdminProduct): BasicsValues => ({
  name: p.name,
  slug: p.slug,
  shortDescription: p.shortDescription ?? '',
  description: p.description ?? '',
  careInstructions: p.careInstructions ?? '',
  searchKeywords: p.searchKeywords ?? '',
  isFeatured: p.isFeatured,
  isNewArrival: p.isNewArrival,
  isBestSellerPinned: p.isBestSellerPinned,
});

export function BasicsTab({ product, canEdit }: TabProps) {
  const save = useSaveProduct(product);
  const toProblem = useSaveProblem();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<BasicsValues>({ resolver: zodResolver(basicsSchema), values: basicsOf(product) });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setSaved(false);
    try {
      await save({
        name: values.name,
        slug: values.slug,
        shortDescription: textOrNull(values.shortDescription),
        description: textOrNull(values.description),
        careInstructions: textOrNull(values.careInstructions),
        searchKeywords: textOrNull(values.searchKeywords),
        isFeatured: values.isFeatured,
        isNewArrival: values.isNewArrival,
        isBestSellerPinned: values.isBestSellerPinned,
      });
      setSaved(true);
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(
        toProblem(error, product.id, setError, [
          'name',
          'slug',
          'shortDescription',
          'description',
          'careInstructions',
          'searchKeywords',
        ]),
      );
    }
  });

  return (
    <form onSubmit={submit} noValidate className="max-w-4xl space-y-6">
      <FormAlert problem={problem} />
      <fieldset disabled={!canEdit} className="space-y-6">
        <legend className="sr-only">Basics</legend>
        <Card title="Basics">
          <div className="space-y-4">
            <TextField
              label="Name"
              required
              maxLength={150}
              error={errors.name?.message}
              {...register('name')}
            />
            <TextField
              label="Web address name (slug)"
              required
              maxLength={160}
              hint="Changing it breaks old links to this product; no redirect is kept."
              error={errors.slug?.message}
              {...register('slug')}
            />
            <TextAreaField
              label="Short description"
              maxLength={300}
              rows={2}
              error={errors.shortDescription?.message}
              {...register('shortDescription')}
            />
            <TextAreaField
              label="Description"
              maxLength={20000}
              rows={8}
              hint="Simple formatting (HTML) is allowed; the server removes anything unsafe."
              error={errors.description?.message}
              {...register('description')}
            />
            <TextAreaField
              label="Care instructions"
              maxLength={5000}
              rows={3}
              error={errors.careInstructions?.message}
              {...register('careInstructions')}
            />
            <TextField
              label="Search keywords"
              maxLength={500}
              hint="Extra words shoppers may search for, separated by commas."
              error={errors.searchKeywords?.message}
              {...register('searchKeywords')}
            />
          </div>
        </Card>
        <Card title="Highlights">
          <div className="space-y-3">
            <CheckboxField label="Featured" {...register('isFeatured')} />
            <CheckboxField label="New arrival" {...register('isNewArrival')} />
            <CheckboxField label="Pinned as best seller" {...register('isBestSellerPinned')} />
          </div>
        </Card>
      </fieldset>
      {canEdit && <SaveBar saving={isSubmitting} dirty={isDirty} saved={saved} />}
    </form>
  );
}

// Category, brand & attributes -------------------------------------------------------------------

export function CategoryTab({ product, canEdit }: TabProps) {
  return (
    <div className="max-w-4xl space-y-6">
      <CategoryBrandCard product={product} canEdit={canEdit} />
      <AttributesCard product={product} canEdit={canEdit} />
    </div>
  );
}

function CategoryBrandCard({ product, canEdit }: TabProps) {
  const save = useSaveProduct(product);
  const toProblem = useSaveProblem();
  const categories = useCategoryOptions();
  const brands = useBrandOptions();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<CategoryValues>({
    resolver: zodResolver(categorySchema),
    values: { categoryId: product.category.id, brandId: product.brand?.id ?? '' },
  });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setSaved(false);
    try {
      await save({
        categoryId: values.categoryId,
        brandId: values.brandId === '' ? null : values.brandId,
      });
      setSaved(true);
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(toProblem(error, product.id, setError, ['categoryId', 'brandId']));
    }
  });

  const editable = canEdit && categories.allowed;
  return (
    <Card title="Category and brand">
      {!editable ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-ink-600">Category</dt>
          <dd>{product.category.name}</dd>
          <dt className="text-ink-600">Brand</dt>
          <dd>{product.brand?.name ?? 'No brand'}</dd>
        </dl>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <FormAlert problem={problem} />
          <div className="grid gap-4 md:grid-cols-2">
            <SelectField
              label="Category"
              required
              error={errors.categoryId?.message}
              {...register('categoryId')}
            >
              {categories.isPending && (
                <option value={product.category.id}>{product.category.name}</option>
              )}
              {(categories.data ?? []).map((c) => (
                <option
                  key={c.id}
                  value={c.id}
                  disabled={c.status === 'INACTIVE' && c.id !== product.category.id}
                >
                  {c.label}
                </option>
              ))}
            </SelectField>
            {brands.allowed ? (
              <SelectField label="Brand" error={errors.brandId?.message} {...register('brandId')}>
                <option value="">No brand</option>
                {brands.isPending && product.brand !== null && (
                  <option value={product.brand.id}>{product.brand.name}</option>
                )}
                {(brands.data ?? []).map((b) => (
                  <option
                    key={b.id}
                    value={b.id}
                    disabled={b.status === 'INACTIVE' && b.id !== product.brand?.id}
                  >
                    {b.name}
                    {b.status === 'INACTIVE' ? ' (inactive)' : ''}
                  </option>
                ))}
              </SelectField>
            ) : (
              <p className="text-sm">Brand: {product.brand?.name ?? 'No brand'}</p>
            )}
          </div>
          {product.status === 'ACTIVE' && (
            <p className="text-sm text-ink-600">
              The product is live: the new category must not have required attributes this product
              lacks.
            </p>
          )}
          <SaveBar saving={isSubmitting} dirty={isDirty} saved={saved} />
        </form>
      )}
    </Card>
  );
}

function AttributesCard({ product, canEdit }: TabProps) {
  const save = useSaveProduct(product);
  const withReauthProblem = useSaveProblem();
  const rules = useCategoryAttributes(product.category.id);
  const attributes = useAttributeOptions();
  const initial = product.attributeValues.map((a) => a.valueId);
  const [selected, setSelected] = useState<string[]>(initial);
  const [extra, setExtra] = useState<string[]>([]);
  const [adding, setAdding] = useState('');
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const addId = useId();

  // Attributes carried by the variants are set per variant, not here.
  const axisIds = new Set(product.variants.flatMap((v) => v.attributes.map((a) => a.attributeId)));
  const rows: { id: string; name: string; required: boolean }[] = [];
  const pushRow = (id: string, name: string, required: boolean) => {
    if (axisIds.has(id) || rows.some((r) => r.id === id)) return;
    rows.push({ id, name, required });
  };
  for (const rule of rules.data ?? [])
    pushRow(rule.attributeId, rule.attribute.name, rule.isRequired);
  for (const link of product.attributeValues) pushRow(link.attributeId, link.attributeName, false);
  for (const id of extra) {
    const attribute = attributes.data?.find((a) => a.id === id);
    if (attribute !== undefined) pushRow(attribute.id, attribute.name, false);
  }

  const changed =
    selected.length !== initial.length || selected.some((id) => !initial.includes(id));
  const toggle = (valueId: string, on: boolean) =>
    setSelected((ids) => (on ? [...ids, valueId] : ids.filter((id) => id !== valueId)));

  const submit = async () => {
    setSaving(true);
    setProblem(null);
    setSaved(false);
    try {
      await save({ attributeValueIds: selected });
      setSaved(true);
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) {
        setProblem(withReauthProblem(error, product.id, () => undefined, []));
      }
    } finally {
      setSaving(false);
    }
  };

  if (!attributes.allowed) {
    return (
      <Card title="Attributes">
        {product.attributeValues.length === 0 ? (
          <p className="text-sm text-ink-600">No attribute values.</p>
        ) : (
          <ul className="text-sm">
            {product.attributeValues.map((a) => (
              <li key={a.valueId}>
                {a.attributeName}: {a.value}
              </li>
            ))}
          </ul>
        )}
      </Card>
    );
  }

  const addable = (attributes.data ?? []).filter(
    (a) => a.status === 'ACTIVE' && !rows.some((r) => r.id === a.id) && !axisIds.has(a.id),
  );

  return (
    <Card title="Attributes">
      <FormAlert problem={problem} className="mb-4" />
      {rules.isError && (
        <FormAlert tone="info" className="mb-4">
          The category&apos;s attribute rules could not be loaded; required attributes are not
          marked.
        </FormAlert>
      )}
      {rows.length === 0 ? (
        <p className="text-sm text-ink-600">
          This category asks for no attributes. You can still add one below.
        </p>
      ) : (
        <div className="space-y-5">
          {rows.map((row) => (
            <AttributeValuePicker
              key={row.id}
              attributeId={row.id}
              name={row.name}
              required={row.required}
              selected={selected}
              disabled={!canEdit}
              onToggle={toggle}
            />
          ))}
        </div>
      )}
      {canEdit && (
        <>
          {addable.length > 0 && (
            <div className="mt-5 flex flex-wrap items-end gap-3">
              <div className="min-w-0 flex-1">
                <label htmlFor={addId} className="mb-1.5 block text-sm font-medium">
                  Add an attribute
                </label>
                <select
                  id={addId}
                  value={adding}
                  onChange={(event) => setAdding(event.target.value)}
                  className="h-11 w-full rounded-sm border border-line-400 bg-white px-3 text-sm"
                >
                  <option value="">Choose…</option>
                  {addable.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={adding === ''}
                onClick={() => {
                  setExtra((ids) => [...ids, adding]);
                  setAdding('');
                }}
              >
                Add
              </Button>
            </div>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button size="sm" disabled={!changed || saving} onClick={() => void submit()}>
              {saving ? 'Saving…' : 'Save attributes'}
            </Button>
            {saved && !changed && (
              <p role="status" className="text-sm text-success-800">
                Saved.
              </p>
            )}
          </div>
        </>
      )}
      {product.productType === 'VARIABLE' && axisIds.size > 0 && (
        <p className="mt-4 text-sm text-ink-600">
          Options that make the variants (
          {[
            ...new Set(product.variants.flatMap((v) => v.attributes.map((a) => a.attributeName))),
          ].join(', ')}
          ) are set on each variant.
        </p>
      )}
    </Card>
  );
}

function AttributeValuePicker({
  attributeId,
  name,
  required,
  selected,
  disabled,
  onToggle,
}: {
  attributeId: string;
  name: string;
  required: boolean;
  selected: string[];
  disabled: boolean;
  onToggle: (valueId: string, on: boolean) => void;
}) {
  const values = useAttributeValues(attributeId);
  return (
    <fieldset>
      <legend className="mb-2 flex items-center gap-2 text-sm font-medium">
        {name}
        {required && <Badge tone="warn">Required</Badge>}
      </legend>
      {values.isPending ? (
        <Skeleton className="h-8" />
      ) : values.isError ? (
        <ErrorState error={values.error} onRetry={() => void values.refetch()} />
      ) : values.data.length === 0 ? (
        <p className="text-sm text-ink-600">This attribute has no values yet.</p>
      ) : (
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {values.data.map((value) => (
            <CheckboxField
              key={value.id}
              label={`${value.value}${value.status === 'INACTIVE' ? ' (inactive)' : ''}`}
              checked={selected.includes(value.id)}
              disabled={disabled || (value.status === 'INACTIVE' && !selected.includes(value.id))}
              onChange={(event) => onToggle(value.id, event.target.checked)}
            />
          ))}
        </div>
      )}
    </fieldset>
  );
}

// Pricing & tax ----------------------------------------------------------------------------------

export function PricingTab({ product, canEdit }: TabProps) {
  const save = useSaveProduct(product);
  const toProblem = useSaveProblem();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<PricingValues>({
    resolver: zodResolver(pricingSchema),
    values: { hsnCode: product.hsnCode ?? '' },
  });
  const typed = (useWatch({ control, name: 'hsnCode' }) ?? '').trim();
  const hsn = useHsnCodes(/^\d{2,8}$/.test(typed) ? typed : '');
  const listId = useId();

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setSaved(false);
    try {
      await save({ hsnCode: textOrNull(values.hsnCode) });
      setSaved(true);
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(toProblem(error, product.id, setError, ['hsnCode']));
    }
  });

  return (
    <div className="max-w-4xl space-y-6">
      <Card title="Tax">
        <form onSubmit={submit} noValidate className="space-y-4">
          <FormAlert problem={problem} />
          <TextField
            label="HSN code"
            inputMode="numeric"
            maxLength={8}
            disabled={!canEdit}
            list={hsn.allowed ? listId : undefined}
            hint="4–8 digits. Empty: the category's tax assignment applies."
            error={errors.hsnCode?.message}
            {...register('hsnCode')}
          />
          {hsn.allowed && (
            <datalist id={listId}>
              {(hsn.data ?? []).map((h) => (
                <option key={h.id} value={h.hsnCode}>
                  {[h.description, h.defaultTaxRate ? `${h.defaultTaxRate.ratePercent}%` : null]
                    .filter(Boolean)
                    .join(' · ')}
                </option>
              ))}
            </datalist>
          )}
          <p className="text-sm" aria-live="polite">
            {product.tax !== null ? (
              <>
                GST that applies: <strong>{product.tax.ratePercent}%</strong> (
                {product.tax.source === 'PRODUCT'
                  ? `from HSN ${product.tax.hsnCode ?? ''}`.trim()
                  : 'from the category'}
                )
              </>
            ) : (
              <span className="text-danger-600">
                No GST rate applies yet. Publishing needs one: add an HSN code with a rate, or a tax
                assignment for the category.
              </span>
            )}
          </p>
          {canEdit && <SaveBar saving={isSubmitting} dirty={isDirty} saved={saved} />}
        </form>
      </Card>
      <Card title="Prices">
        <p className="text-sm">
          Price range of active variants: <strong>{priceRangeText(product.priceRange)}</strong>
        </p>
        <p className="mt-2 text-sm text-ink-600">
          MRP, selling price and cost are set per variant on the Variants tab.
        </p>
      </Card>
    </div>
  );
}

// SEO & legal ------------------------------------------------------------------------------------

const seoOf = (p: AdminProduct): SeoValues => ({
  seoTitle: p.seo.title ?? '',
  seoDescription: p.seo.description ?? '',
  countryOfOrigin: p.legal.countryOfOrigin ?? '',
  manufacturerName: p.legal.manufacturerName ?? '',
  manufacturerAddress: p.legal.manufacturerAddress ?? '',
  importerName: p.legal.importerName ?? '',
  importerAddress: p.legal.importerAddress ?? '',
});

export function SeoTab({ product, canEdit }: TabProps) {
  const save = useSaveProduct(product);
  const toProblem = useSaveProblem();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<SeoValues>({ resolver: zodResolver(seoSchema), values: seoOf(product) });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setSaved(false);
    try {
      await save({
        seo: { title: textOrNull(values.seoTitle), description: textOrNull(values.seoDescription) },
        legal: {
          countryOfOrigin: textOrNull(values.countryOfOrigin),
          manufacturerName: textOrNull(values.manufacturerName),
          manufacturerAddress: textOrNull(values.manufacturerAddress),
          importerName: textOrNull(values.importerName),
          importerAddress: textOrNull(values.importerAddress),
        },
      });
      setSaved(true);
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(
        toProblem(
          error,
          product.id,
          setError,
          [
            'seoTitle',
            'seoDescription',
            'countryOfOrigin',
            'manufacturerName',
            'manufacturerAddress',
            'importerName',
            'importerAddress',
          ],
          {
            'seo.title': 'seoTitle',
            'seo.description': 'seoDescription',
            'legal.countryOfOrigin': 'countryOfOrigin',
            'legal.manufacturerName': 'manufacturerName',
            'legal.manufacturerAddress': 'manufacturerAddress',
            'legal.importerName': 'importerName',
            'legal.importerAddress': 'importerAddress',
          },
        ),
      );
    }
  });

  return (
    <form onSubmit={submit} noValidate className="max-w-4xl space-y-6">
      <FormAlert problem={problem} />
      <fieldset disabled={!canEdit} className="space-y-6">
        <legend className="sr-only">SEO and legal</legend>
        <Card title="Search engines">
          <div className="space-y-4">
            <TextField
              label="Page title"
              maxLength={70}
              hint="Up to 70 characters. The product name is used when empty."
              error={errors.seoTitle?.message}
              {...register('seoTitle')}
            />
            <TextAreaField
              label="Meta description"
              maxLength={160}
              rows={3}
              hint="Up to 160 characters."
              error={errors.seoDescription?.message}
              {...register('seoDescription')}
            />
          </div>
        </Card>
        <Card title="Legal details">
          <div className="grid gap-4 md:grid-cols-2">
            <TextField
              label="Country of origin"
              maxLength={80}
              error={errors.countryOfOrigin?.message}
              {...register('countryOfOrigin')}
            />
            <TextField
              label="Manufacturer"
              maxLength={150}
              error={errors.manufacturerName?.message}
              {...register('manufacturerName')}
            />
            <TextAreaField
              label="Manufacturer address"
              maxLength={1000}
              rows={3}
              error={errors.manufacturerAddress?.message}
              {...register('manufacturerAddress')}
            />
            <TextField
              label="Importer"
              maxLength={150}
              error={errors.importerName?.message}
              {...register('importerName')}
            />
            <TextAreaField
              label="Importer address"
              maxLength={1000}
              rows={3}
              error={errors.importerAddress?.message}
              {...register('importerAddress')}
            />
          </div>
        </Card>
      </fieldset>
      {canEdit && <SaveBar saving={isSubmitting} dirty={isDirty} saved={saved} />}
    </form>
  );
}
