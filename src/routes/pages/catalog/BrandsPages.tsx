import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonClasses } from '@/components/ui/Button';
import { CheckboxField, TextField } from '@/components/ui/Field';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import {
  brandBody,
  brandSchema,
  brandValues,
  catalogKeys,
  CatalogTabs,
  createBrand,
  deleteBrand,
  getBrand,
  ImageFields,
  listBrands,
  MasterFilters,
  MasterStatusBadge,
  restoreBrand,
  SeoCard,
  TextAreaField,
  Thumb,
  updateBrand,
  useListParams,
  type Brand,
  type BrandValues,
} from '@/features/catalog';
import { LargerScreenNotice } from '@/features/staff';
import { isNotFound, STALE } from '@/lib/apiClient';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

import { NotFoundPage } from '../ErrorPages';
import { RecordActions } from './RecordActions';

/** `/brands` — the Brands tab of Categories & brands. */
export function BrandsListPage() {
  const { page, q, status, update, hrefFor, filtered } = useListParams('/brands');
  const canCreate = usePermission('brands.create');
  const query = { page, ...(q !== '' ? { q } : {}), ...(status !== undefined ? { status } : {}) };
  const brands = useQuery({
    queryKey: catalogKeys.brands.list(query),
    queryFn: ({ signal }) => listBrands(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Categories & brands"
        actions={
          canCreate ? (
            <Link to="/brands/new" className={buttonClasses({ size: 'sm' })}>
              New brand
            </Link>
          ) : undefined
        }
      />
      <CatalogTabs />
      <LargerScreenNotice />
      <MasterFilters
        label="Filter brands"
        q={q}
        status={status}
        placeholder="Brand name"
        onChange={update}
      />
      {brands.isPending ? (
        <Skeleton className="h-64" />
      ) : brands.isError ? (
        <ErrorState error={brands.error} onRetry={() => void brands.refetch()} />
      ) : brands.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No brands match these filters' : 'No brands yet'}>
          {filtered ? 'Try another search or clear the filters.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {brands.data.meta?.totalItems ?? brands.data.items.length} brands
          </p>
          <TableWrap label="Brands">
            <thead>
              <tr>
                <th className={th}>Brand</th>
                <th className={th}>Products</th>
                <th className={th}>Order</th>
                <th className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {brands.data.items.map((brand) => (
                <tr key={brand.id}>
                  <td className={td}>
                    <div className="flex items-center gap-3">
                      <Thumb url={brand.logo?.url} />
                      <div className="min-w-0">
                        <Link to={`/brands/${brand.id}`} className="font-semibold text-wine-800">
                          {brand.name}
                        </Link>
                        <div className="break-all text-ink-600">{brand.slug}</div>
                      </div>
                      {brand.isFeatured && <Badge tone="info">Featured</Badge>}
                    </div>
                  </td>
                  <td className={td}>{brand.productCount ?? '—'}</td>
                  <td className={td}>{brand.sortOrder}</td>
                  <td className={td}>
                    <MasterStatusBadge status={brand.status} deletedAt={brand.deletedAt} />
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination
            page={page}
            totalPages={brands.data.meta?.totalPages ?? 1}
            hrefFor={hrefFor}
          />
        </>
      )}
    </>
  );
}

/** `/brands/new` and `/brands/:brandId`. */
export function BrandEditPage() {
  const { brandId } = useParams();
  const brand = useQuery({
    queryKey: catalogKeys.brands.detail(brandId ?? ''),
    queryFn: ({ signal }) => getBrand(brandId ?? '', signal),
    enabled: brandId !== undefined,
  });
  if (brandId !== undefined && brand.isPending) return <Skeleton className="h-96" />;
  if (brand.isError) {
    if (isNotFound(brand.error)) return <NotFoundPage />;
    return <ErrorState error={brand.error} onRetry={() => void brand.refetch()} />;
  }
  return <BrandForm key={brandId ?? 'new'} brand={brand.data ?? null} />;
}

const BRAND_FIELDS = [
  'name',
  'slug',
  'description',
  'sortOrder',
  'logo.url',
  'logo.publicId',
  'seo.title',
  'seo.description',
] as const;

function BrandForm({ brand }: { brand: Brand | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const creating = brand === null;
  const canCreate = usePermission('brands.create');
  const canUpdate = usePermission('brands.update');
  const canDelete = usePermission('brands.delete');
  const deleted = brand?.deletedAt != null;
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saved, setSaved] = useState<string | null>(
    (location.state as { saved?: string } | null)?.saved ?? null,
  );

  const lock = creating
    ? canCreate
      ? null
      : 'You cannot create brands.'
    : deleted
      ? 'This brand is deleted. Restore it to make changes.'
      : canUpdate
        ? null
        : 'You can see this brand but not change it.';
  const readOnly = lock !== null;

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<BrandValues>({
    resolver: zodResolver(brandSchema),
    defaultValues: brandValues(brand),
  });

  const logoUrl = useWatch({ control, name: 'logo.url' });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: catalogKeys.brands.all() });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setSaved(null);
    try {
      const body = brandBody(values);
      if (creating) {
        const created = await withReauth(() => createBrand(body));
        refresh();
        void navigate(`/brands/${created.id}`, {
          replace: true,
          state: { saved: 'Brand created.' },
        });
        return;
      }
      reset(brandValues(await withReauth(() => updateBrand(brand.id, body))));
      refresh();
      setSaved('Changes saved.');
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, BRAND_FIELDS));
    }
  });

  return (
    <>
      <PageHeader
        title={creating ? 'New brand' : brand.name}
        back={{ to: '/brands', label: 'Brands' }}
        status={
          brand !== null ? (
            <>
              <MasterStatusBadge status={brand.status} deletedAt={brand.deletedAt} />
              {brand.isFeatured && <Badge tone="info">Featured</Badge>}
            </>
          ) : undefined
        }
        actions={
          brand !== null ? (
            <RecordActions
              noun="brand"
              name={brand.name}
              deleted={deleted}
              allowed={canDelete}
              consequences={[
                'It disappears from the storefront brand list.',
                'A brand used by active products cannot be deleted; deactivate it instead.',
              ]}
              onDelete={async () => {
                await deleteBrand(brand.id);
                refresh();
                void navigate('/brands', { replace: true });
              }}
              onRestore={async () => {
                await restoreBrand(brand.id);
                refresh();
                setSaved('Brand restored.');
              }}
              onRestoreFailed={setProblem}
            />
          ) : undefined
        }
      />
      <LargerScreenNotice />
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
                maxLength={80}
                error={errors.name?.message}
                {...register('name')}
              />
              <TextField
                label="Slug"
                hint={
                  creating
                    ? 'Used in the storefront address. Leave empty to make one from the name.'
                    : 'Changing it changes the storefront address.'
                }
                error={errors.slug?.message}
                {...register('slug')}
              />
              <TextAreaField
                label="Description"
                error={errors.description?.message}
                {...register('description')}
              />
              <TextField
                label="Sort order"
                inputMode="numeric"
                hint="Lower numbers come first."
                className="max-w-xs"
                error={errors.sortOrder?.message}
                {...register('sortOrder')}
              />
              <CheckboxField label="Active (shown on the storefront)" {...register('active')} />
              <CheckboxField label="Featured brand" {...register('isFeatured')} />
            </div>
          </Card>
          <Card title="Logo">
            <ImageFields
              legend="Logo"
              url={register('logo.url')}
              publicId={register('logo.publicId')}
              errors={errors.logo}
              preview={logoUrl}
              upload={
                canUpdate && !readOnly
                  ? {
                      purpose: 'BRAND_LOGO',
                      onUploaded: (image) => {
                        setValue('logo.url', image.url, { shouldDirty: true });
                        setValue('logo.publicId', image.publicId, { shouldDirty: true });
                      },
                    }
                  : undefined
              }
            />
          </Card>
          <SeoCard
            title={register('seo.title')}
            description={register('seo.description')}
            errors={errors.seo}
          />
        </fieldset>
        {!readOnly && (
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : creating ? 'Create brand' : 'Save changes'}
          </Button>
        )}
      </form>
    </>
  );
}
