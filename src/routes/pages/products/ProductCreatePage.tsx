import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router';

import { Card, PageHeader } from '@/components/admin/Layout';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { ReauthCancelled, useReauth } from '@/features/auth';
import {
  checkDuplicate,
  createProduct,
  createProductSchema,
  TextAreaField,
  toCreateBody,
  useBrandOptions,
  useCategoryOptions,
  useProductCache,
  type CreateProductValues,
} from '@/features/products';
import { LargerScreenNotice } from '@/features/staff';
import { applyApiError, type FormProblem } from '@/lib/forms';

const FIELDS = [
  'productType',
  'name',
  'slug',
  'categoryId',
  'brandId',
  'shortDescription',
  'hsnCode',
  'sku',
  'barcode',
  'mrp',
  'sellingPrice',
  'compareAtPrice',
  'costPrice',
  'weightGrams',
] as const;

/** API field names of the SIMPLE product's variant → this form's fields. */
const ALIASES = {
  'variant.sku': 'sku',
  'variant.barcode': 'barcode',
  'variant.mrp': 'mrp',
  'variant.sellingPrice': 'sellingPrice',
  'variant.compareAtPrice': 'compareAtPrice',
  'variant.costPrice': 'costPrice',
  'variant.weightGrams': 'weightGrams',
} as const;

/** `/products/new` — creates a draft; variants (for a product with variants) and images follow. */
export function ProductCreatePage() {
  const navigate = useNavigate();
  const withReauth = useReauth();
  const cache = useProductCache();
  const categories = useCategoryOptions();
  const brands = useBrandOptions();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [nameHint, setNameHint] = useState<string | null>(null);
  const [skuHint, setSkuHint] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<CreateProductValues, unknown, Parameters<typeof toCreateBody>[0]>({
    resolver: zodResolver(createProductSchema),
    defaultValues: {
      productType: 'SIMPLE',
      name: '',
      slug: '',
      categoryId: '',
      brandId: '',
      shortDescription: '',
      hsnCode: '',
      sku: '',
      barcode: '',
      mrp: '',
      sellingPrice: '',
      compareAtPrice: '',
      costPrice: '',
      weightGrams: '',
    },
  });
  const productType = useWatch({ control, name: 'productType' });

  /** Friendly early warning; the API still refuses a duplicate on save (409). */
  const checkName = async () => {
    const { name, categoryId } = getValues();
    setNameHint(null);
    if (name.trim().length < 2 || categoryId === '') return;
    try {
      const result = await checkDuplicate({ field: 'name', value: name.trim(), categoryId });
      if (!result.available && result.conflict !== null) {
        setNameHint(`“${result.conflict.productName}” already uses this name in this category.`);
      }
    } catch {
      // Only a hint: a failed check never blocks the form.
    }
  };
  const checkSku = async () => {
    const sku = getValues('sku').trim();
    setSkuHint(null);
    if (sku === '') return;
    try {
      const result = await checkDuplicate({ field: 'sku', value: sku });
      if (result.valid && !result.available && result.conflict !== null) {
        setSkuHint(`This SKU is already used by “${result.conflict.productName}”.`);
      }
    } catch {
      // Only a hint.
    }
  };

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const created = await withReauth(() => createProduct(toCreateBody(values)));
      cache.refresh(created.id).catch(() => undefined);
      const tab = created.productType === 'VARIABLE' ? 'variants' : 'images';
      void navigate(`/products/${created.id}?tab=${tab}`, {
        state: { created: created.warnings },
      });
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, FIELDS, ALIASES));
    }
  });

  return (
    <>
      <PageHeader title="New product" back={{ to: '/products', label: 'Products' }} />
      <LargerScreenNotice />
      <form onSubmit={submit} noValidate className="max-w-4xl space-y-6">
        <FormAlert problem={problem} />
        <Card title="Basics">
          <div className="space-y-4">
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-ink-900">Product type</legend>
              <div className="flex flex-wrap gap-6 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    value="SIMPLE"
                    className="h-5 w-5 accent-wine-700"
                    {...register('productType')}
                  />
                  Simple (one SKU)
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    value="VARIABLE"
                    className="h-5 w-5 accent-wine-700"
                    {...register('productType')}
                  />
                  With variants (size, colour…)
                </label>
              </div>
            </fieldset>
            <TextField
              label="Name"
              required
              maxLength={150}
              error={errors.name?.message}
              hint={nameHint ?? undefined}
              {...register('name', { onBlur: () => void checkName() })}
            />
            <TextField
              label="Web address name (slug)"
              maxLength={160}
              hint="Made from the name when left empty."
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
          </div>
        </Card>

        <Card title="Category and brand">
          <div className="grid gap-4 md:grid-cols-2">
            {categories.allowed ? (
              <SelectField
                label="Category"
                required
                error={errors.categoryId?.message}
                {...register('categoryId', { onChange: () => void checkName() })}
              >
                <option value="">
                  {categories.isPending ? 'Loading categories…' : 'Choose a category'}
                </option>
                {(categories.data ?? []).map((c) => (
                  <option key={c.id} value={c.id} disabled={c.status === 'INACTIVE'}>
                    {c.label}
                  </option>
                ))}
              </SelectField>
            ) : (
              <FormAlert tone="info">
                Choosing a category needs permission to view categories. Ask an administrator.
              </FormAlert>
            )}
            {brands.allowed && (
              <SelectField label="Brand" error={errors.brandId?.message} {...register('brandId')}>
                <option value="">No brand</option>
                {(brands.data ?? []).map((b) => (
                  <option key={b.id} value={b.id} disabled={b.status === 'INACTIVE'}>
                    {b.name}
                    {b.status === 'INACTIVE' ? ' (inactive)' : ''}
                  </option>
                ))}
              </SelectField>
            )}
            <TextField
              label="HSN code"
              inputMode="numeric"
              maxLength={8}
              hint="4–8 digits. Without it, the category's tax assignment applies."
              error={errors.hsnCode?.message}
              {...register('hsnCode')}
            />
          </div>
        </Card>

        {productType === 'SIMPLE' ? (
          <Card title="SKU and price">
            <div className="grid gap-4 md:grid-cols-2">
              <TextField
                label="SKU"
                required
                maxLength={32}
                autoCapitalize="characters"
                hint={skuHint ?? 'Letters, digits, "-" or "_".'}
                error={errors.sku?.message}
                {...register('sku', { onBlur: () => void checkSku() })}
              />
              <TextField
                label="Barcode"
                maxLength={64}
                error={errors.barcode?.message}
                {...register('barcode')}
              />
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
              <TextField
                label="Cost price (₹)"
                inputMode="decimal"
                hint="Seen only by staff who may edit products or view reports."
                error={errors.costPrice?.message}
                {...register('costPrice')}
              />
              <TextField
                label="Weight (grams)"
                inputMode="decimal"
                error={errors.weightGrams?.message}
                {...register('weightGrams')}
              />
            </div>
            <p className="mt-4 text-sm text-ink-600">
              Opening stock is added later in Inventory (stock in), not here.
            </p>
          </Card>
        ) : (
          <FormAlert tone="info">
            After saving, add the variants on the Variants tab: pick the options (for example size
            and colour) and the variants are generated with their SKUs.
          </FormAlert>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={isSubmitting || !categories.allowed}>
            {isSubmitting ? 'Saving…' : 'Save as draft'}
          </Button>
          <p className="text-sm text-ink-600">
            The product stays a draft until it has an image and you publish it.
          </p>
        </div>
      </form>
    </>
  );
}
