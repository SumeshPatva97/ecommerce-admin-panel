import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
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
  catalogKeys,
  CatalogTabs,
  collectionBody,
  collectionSchema,
  collectionValues,
  createCollection,
  deleteCollection,
  getCollection,
  ImageFields,
  listCollectionMembers,
  listCollections,
  MasterFilters,
  MasterStatusBadge,
  MAX_COLLECTION_PRODUCTS,
  restoreCollection,
  searchPickerProducts,
  SeoCard,
  setCollectionProducts,
  TextAreaField,
  Thumb,
  updateCollection,
  useListParams,
  type Collection,
  type CollectionValues,
  type PickerProduct,
} from '@/features/catalog';
import { LargerScreenNotice } from '@/features/staff';
import { isNotFound, STALE } from '@/lib/apiClient';
import { formatDateTime } from '@/lib/dates';
import { applyApiError, toProblem, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

import { NotFoundPage } from '../ErrorPages';
import { RecordActions } from './RecordActions';

function windowText(c: Collection): string {
  if (c.startsAt === null && c.endsAt === null) return 'Always';
  const from = c.startsAt !== null ? formatDateTime(c.startsAt) : 'now';
  const to = c.endsAt !== null ? formatDateTime(c.endsAt) : 'no end';
  return `${from} – ${to}`;
}

/** `/collections` — the Collections tab of Categories & brands. */
export function CollectionsListPage() {
  const { page, q, status, update, hrefFor, filtered } = useListParams('/collections');
  const canCreate = usePermission('collections.create');
  const query = { page, ...(q !== '' ? { q } : {}), ...(status !== undefined ? { status } : {}) };
  const collections = useQuery({
    queryKey: catalogKeys.collections.list(query),
    queryFn: ({ signal }) => listCollections(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Categories & brands"
        actions={
          canCreate ? (
            <Link to="/collections/new" className={buttonClasses({ size: 'sm' })}>
              New collection
            </Link>
          ) : undefined
        }
      />
      <CatalogTabs />
      <LargerScreenNotice />
      <MasterFilters
        label="Filter collections"
        q={q}
        status={status}
        placeholder="Collection name"
        onChange={update}
      />
      {collections.isPending ? (
        <Skeleton className="h-64" />
      ) : collections.isError ? (
        <ErrorState error={collections.error} onRetry={() => void collections.refetch()} />
      ) : collections.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No collections match these filters' : 'No collections yet'}>
          {filtered ? 'Try another search or clear the filters.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {collections.data.meta?.totalItems ?? collections.data.items.length} collections
          </p>
          <TableWrap label="Collections">
            <thead>
              <tr>
                <th className={th}>Collection</th>
                <th className={th}>Visible</th>
                <th className={th}>Products</th>
                <th className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {collections.data.items.map((c) => (
                <tr key={c.id}>
                  <td className={td}>
                    <div className="flex items-center gap-3">
                      <Thumb url={c.heroImage?.url} />
                      <div className="min-w-0">
                        <Link to={`/collections/${c.id}`} className="font-semibold text-wine-800">
                          {c.name}
                        </Link>
                        <div className="break-all text-ink-600">{c.slug}</div>
                      </div>
                      {c.isFeatured && <Badge tone="info">Featured</Badge>}
                    </div>
                  </td>
                  <td className={td}>{windowText(c)}</td>
                  <td className={td}>{c.productCount ?? '—'}</td>
                  <td className={td}>
                    <MasterStatusBadge status={c.status} deletedAt={c.deletedAt} />
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination
            page={page}
            totalPages={collections.data.meta?.totalPages ?? 1}
            hrefFor={hrefFor}
          />
        </>
      )}
    </>
  );
}

/** `/collections/new` and `/collections/:collectionId` — details and the product picker. */
export function CollectionEditPage() {
  const { collectionId } = useParams();
  const collection = useQuery({
    queryKey: catalogKeys.collections.detail(collectionId ?? ''),
    queryFn: ({ signal }) => getCollection(collectionId ?? '', signal),
    enabled: collectionId !== undefined,
  });
  if (collectionId !== undefined && collection.isPending) return <Skeleton className="h-96" />;
  if (collection.isError) {
    if (isNotFound(collection.error)) return <NotFoundPage />;
    return <ErrorState error={collection.error} onRetry={() => void collection.refetch()} />;
  }
  return <CollectionForm key={collectionId ?? 'new'} collection={collection.data ?? null} />;
}

const COLLECTION_FIELDS = [
  'name',
  'slug',
  'description',
  'sortOrder',
  'startsAt',
  'endsAt',
  'heroImage.url',
  'heroImage.publicId',
  'seo.title',
  'seo.description',
] as const;

function CollectionForm({ collection }: { collection: Collection | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const creating = collection === null;
  const canCreate = usePermission('collections.create');
  const canUpdate = usePermission('collections.update');
  const canDelete = usePermission('collections.delete');
  const deleted = collection?.deletedAt != null;
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saved, setSaved] = useState<string | null>(
    (location.state as { saved?: string } | null)?.saved ?? null,
  );

  const lock = creating
    ? canCreate
      ? null
      : 'You cannot create collections.'
    : deleted
      ? 'This collection is deleted. Restore it to make changes.'
      : canUpdate
        ? null
        : 'You can see this collection but not change it.';
  const readOnly = lock !== null;

  const {
    register,
    handleSubmit,
    setError,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<CollectionValues>({
    resolver: zodResolver(collectionSchema),
    defaultValues: collectionValues(collection),
  });
  const heroUrl = useWatch({ control, name: 'heroImage.url' });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: catalogKeys.collections.all() });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setSaved(null);
    try {
      const body = collectionBody(values);
      if (creating) {
        const created = await withReauth(() => createCollection(body));
        refresh();
        void navigate(`/collections/${created.id}`, {
          replace: true,
          state: { saved: 'Collection created. Now add its products.' },
        });
        return;
      }
      reset(collectionValues(await withReauth(() => updateCollection(collection.id, body))));
      refresh();
      setSaved('Changes saved.');
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, COLLECTION_FIELDS));
    }
  });

  return (
    <>
      <PageHeader
        title={creating ? 'New collection' : collection.name}
        back={{ to: '/collections', label: 'Collections' }}
        status={
          collection !== null ? (
            <>
              <MasterStatusBadge status={collection.status} deletedAt={collection.deletedAt} />
              {collection.isFeatured && <Badge tone="info">Featured</Badge>}
            </>
          ) : undefined
        }
        actions={
          collection !== null ? (
            <RecordActions
              noun="collection"
              name={collection.name}
              deleted={deleted}
              allowed={canDelete}
              consequences={[
                'It disappears from the storefront.',
                'A collection with active products cannot be deleted; remove them or deactivate it.',
              ]}
              onDelete={async () => {
                await deleteCollection(collection.id);
                refresh();
                void navigate('/collections', { replace: true });
              }}
              onRestore={async () => {
                await restoreCollection(collection.id);
                refresh();
                setSaved('Collection restored.');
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
      <div className="max-w-3xl space-y-6">
        <form onSubmit={submit} noValidate className="space-y-6">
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
                <div className="grid gap-4 md:grid-cols-2">
                  <TextField
                    label="Visible from"
                    type="datetime-local"
                    hint="Empty: visible now."
                    error={errors.startsAt?.message}
                    {...register('startsAt')}
                  />
                  <TextField
                    label="Visible until"
                    type="datetime-local"
                    hint="Empty: no end."
                    error={errors.endsAt?.message}
                    {...register('endsAt')}
                  />
                </div>
                <TextField
                  label="Sort order"
                  inputMode="numeric"
                  hint="Lower numbers come first."
                  className="max-w-xs"
                  error={errors.sortOrder?.message}
                  {...register('sortOrder')}
                />
                <CheckboxField label="Active (shown on the storefront)" {...register('active')} />
                <CheckboxField label="Featured collection" {...register('isFeatured')} />
              </div>
            </Card>
            <Card title="Hero image">
              <p className="mb-3 text-sm text-ink-600">
                The API has no upload for collection images yet: paste the address and public id of
                an image already at Cloudinary.
              </p>
              <ImageFields
                legend="Hero image"
                url={register('heroImage.url')}
                publicId={register('heroImage.publicId')}
                errors={errors.heroImage}
                preview={heroUrl}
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
              {isSubmitting ? 'Saving…' : creating ? 'Create collection' : 'Save changes'}
            </Button>
          )}
        </form>
        {collection !== null && !deleted && (
          <CollectionProducts collection={collection} canEdit={canUpdate} />
        )}
      </div>
    </>
  );
}

/** Members in manual order: search to add, move, remove, then save the whole list. */
function CollectionProducts({ collection, canEdit }: { collection: Collection; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const canSeeProducts = usePermission('products.view');
  const savedIds = collection.productIds ?? [];
  const [ids, setIds] = useState<string[]>(savedIds);
  const [known, setKnown] = useState<Record<string, PickerProduct>>({});
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const members = useQuery({
    queryKey: catalogKeys.collections.members(collection.id),
    queryFn: ({ signal }) => listCollectionMembers(collection.id, signal),
    enabled: canSeeProducts && savedIds.length > 0,
  });
  const results = useQuery({
    queryKey: catalogKeys.productPicker(search),
    queryFn: ({ signal }) => searchPickerProducts({ q: search, limit: 10 }, signal),
    enabled: canSeeProducts && search !== '',
    staleTime: STALE.list,
  });

  const byId = new Map<string, PickerProduct>();
  for (const p of members.data ?? []) byId.set(p.id, p);
  for (const p of Object.values(known)) byId.set(p.id, p);
  const changed = ids.length !== savedIds.length || ids.some((id, i) => id !== savedIds[i]);

  const add = (product: PickerProduct) => {
    setKnown((current) => ({ ...current, [product.id]: product }));
    setIds((current) => (current.includes(product.id) ? current : [...current, product.id]));
    setNotice(null);
  };
  const move = (index: number, by: -1 | 1) =>
    setIds((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      if (item !== undefined) next.splice(index + by, 0, item);
      return next;
    });
  const remove = (id: string) => setIds((current) => current.filter((x) => x !== id));
  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    setSearch(draft.trim());
  };
  const save = async () => {
    setSaving(true);
    setProblem(null);
    setNotice(null);
    try {
      const result = await withReauth(() => setCollectionProducts(collection.id, ids));
      setNotice(`Products saved (${result.count}).`);
      void queryClient.invalidateQueries({ queryKey: catalogKeys.collections.all() });
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) setProblem(toProblem(error));
    } finally {
      setSaving(false);
    }
  };

  if (!canSeeProducts) {
    return (
      <Card title="Products">
        <p className="text-sm text-ink-600">
          {savedIds.length} products. You need permission to view products to change them here.
        </p>
      </Card>
    );
  }

  return (
    <Card title="Products">
      <FormAlert problem={problem} className="mb-4" />
      {notice !== null && (
        <FormAlert tone="success" className="mb-4">
          {notice}
        </FormAlert>
      )}
      {members.isError && (
        <FormAlert tone="error" className="mb-4">
          Product names could not be loaded.
        </FormAlert>
      )}
      {ids.length === 0 ? (
        <p className="mb-4 text-sm text-ink-600">No products in this collection yet.</p>
      ) : (
        <ol
          aria-label="Products in this collection"
          className="mb-4 divide-y divide-line-200 border border-line-200"
        >
          {ids.map((id, index) => {
            const product = byId.get(id);
            const name = product?.name ?? (members.isPending ? 'Loading…' : 'Unknown product');
            return (
              <li key={id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <span className="w-6 text-ink-600">{index + 1}.</span>
                <Thumb url={product?.primaryImageUrl} />
                <span className="min-w-0 flex-1 break-words">{name}</span>
                {canEdit && (
                  <span className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Move ${name} up`}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      Up
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Move ${name} down`}
                      disabled={index === ids.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      Down
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${name}`}
                      onClick={() => remove(id)}
                    >
                      Remove
                    </Button>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {canEdit && (
        <>
          <form
            role="search"
            aria-label="Find products"
            onSubmit={submitSearch}
            className="flex flex-wrap items-end gap-3"
          >
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
              Find products to add
              <input
                type="search"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Product name"
                className="h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700"
              />
            </label>
            <Button type="submit" variant="secondary" size="sm">
              Find
            </Button>
          </form>
          {search !== '' && (
            <div className="mt-3">
              {results.isPending ? (
                <Skeleton className="h-20" />
              ) : results.isError ? (
                <FormAlert problem={toProblem(results.error)} />
              ) : results.data.items.length === 0 ? (
                <p className="text-sm text-ink-600">No products match “{search}”.</p>
              ) : (
                <ul
                  aria-label="Search results"
                  className="divide-y divide-line-200 border border-line-200"
                >
                  {results.data.items.map((product) => {
                    const inList = ids.includes(product.id);
                    return (
                      <li key={product.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                        <Thumb url={product.primaryImageUrl} />
                        <span className="min-w-0 flex-1 break-words">{product.name}</span>
                        <Badge tone="muted">{product.status}</Badge>
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Add ${product.name}`}
                          disabled={inList || ids.length >= MAX_COLLECTION_PRODUCTS}
                          onClick={() => add(product)}
                        >
                          {inList ? 'Added' : 'Add'}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button onClick={() => void save()} disabled={!changed || saving}>
              {saving ? 'Saving…' : 'Save products'}
            </Button>
            {changed && <span className="text-sm text-ink-600">Unsaved changes</span>}
          </div>
        </>
      )}
    </Card>
  );
}
