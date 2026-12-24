import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';

import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonClasses } from '@/components/ui/Button';
import { CheckboxField, SelectField, TextField } from '@/components/ui/Field';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import {
  catalogKeys,
  CatalogTabs,
  categoryBody,
  categorySchema,
  categoryValues,
  createCategory,
  deleteCategory,
  findNode,
  flattenCategoryTree,
  getCategory,
  getCategoryAttributes,
  ImageFields,
  listAttributes,
  listCategories,
  listCategoryTree,
  MasterFilters,
  MasterStatusBadge,
  MAX_CATEGORY_DEPTH,
  reorderCategories,
  restoreCategory,
  SeoCard,
  setCategoryAttributes,
  subtreeHeight,
  subtreeIds,
  TextAreaField,
  Thumb,
  updateCategory,
  useListParams,
  type CategoryAttributeRule,
  type CategoryDetail,
  type CategoryTreeNode,
  type CategoryValues,
} from '@/features/catalog';
import { LargerScreenNotice } from '@/features/staff';
import { isNotFound, STALE } from '@/lib/apiClient';
import { applyApiError, toProblem, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

import { NotFoundPage } from '../ErrorPages';
import { RecordActions } from './RecordActions';

const productsText = (n: number) => (n === 1 ? '1 product' : `${n} products`);

/**
 * `/categories` — the category tree (max depth 3) with sibling reordering. A search or the
 * Deleted filter shows a flat, paginated list instead (the tree view has no search).
 */
export function CategoriesPage() {
  const { page, q, status, update, hrefFor, filtered } = useListParams('/categories');
  const canCreate = usePermission('categories.create');
  const flat = q !== '' || status === 'DELETED';

  return (
    <>
      <PageHeader
        title="Categories & brands"
        actions={
          canCreate ? (
            <Link to="/categories/new" className={buttonClasses({ size: 'sm' })}>
              New category
            </Link>
          ) : undefined
        }
      />
      <CatalogTabs />
      <LargerScreenNotice />
      <MasterFilters
        label="Filter categories"
        q={q}
        status={status}
        placeholder="Category name"
        onChange={update}
      />
      {flat ? (
        <CategoryList page={page} q={q} status={status} hrefFor={hrefFor} />
      ) : (
        <CategoryTree status={status} filtered={filtered} />
      )}
    </>
  );
}

function CategoryList({
  page,
  q,
  status,
  hrefFor,
}: {
  page: number;
  q: string;
  status: ReturnType<typeof useListParams>['status'];
  hrefFor: (n: number) => string;
}) {
  const query = { page, ...(q !== '' ? { q } : {}), ...(status !== undefined ? { status } : {}) };
  const categories = useQuery({
    queryKey: catalogKeys.categories.list(query),
    queryFn: ({ signal }) => listCategories(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });
  if (categories.isPending) return <Skeleton className="h-64" />;
  if (categories.isError) {
    return <ErrorState error={categories.error} onRetry={() => void categories.refetch()} />;
  }
  if (categories.data.items.length === 0) {
    return (
      <EmptyState title="No categories match these filters">
        Try another search or clear the filters.
      </EmptyState>
    );
  }
  return (
    <>
      <p className="mb-2 text-sm text-ink-600" aria-live="polite">
        {categories.data.meta?.totalItems ?? categories.data.items.length} categories
      </p>
      <TableWrap label="Categories">
        <thead>
          <tr>
            <th className={th}>Category</th>
            <th className={th}>Level</th>
            <th className={th}>Order</th>
            <th className={th}>Status</th>
          </tr>
        </thead>
        <tbody>
          {categories.data.items.map((category) => (
            <tr key={category.id}>
              <td className={td}>
                <div className="flex items-center gap-3">
                  <Thumb url={category.image?.url} />
                  <div className="min-w-0">
                    <Link to={`/categories/${category.id}`} className="font-semibold text-wine-800">
                      {category.name}
                    </Link>
                    <div className="break-all text-ink-600">{category.slug}</div>
                  </div>
                </div>
              </td>
              <td className={td}>{category.depth}</td>
              <td className={td}>{category.sortOrder}</td>
              <td className={td}>
                <MasterStatusBadge status={category.status} deletedAt={category.deletedAt} />
              </td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <Pagination
        page={page}
        totalPages={categories.data.meta?.totalPages ?? 1}
        hrefFor={hrefFor}
      />
    </>
  );
}

function CategoryTree({
  status,
  filtered,
}: {
  status: ReturnType<typeof useListParams>['status'];
  filtered: boolean;
}) {
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const canCreate = usePermission('categories.create');
  const canUpdate = usePermission('categories.update');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const query = status !== undefined ? { status } : {};
  const tree = useQuery({
    queryKey: catalogKeys.categories.tree(query),
    queryFn: ({ signal }) => listCategoryTree(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });
  // Reordering needs every live sibling, so only the unfiltered tree offers it.
  const canReorder = canUpdate && status === undefined;

  const move = async (
    siblings: CategoryTreeNode[],
    parentId: string | null,
    index: number,
    by: -1 | 1,
  ) => {
    const ids = siblings.map((s) => s.id);
    const [moved] = ids.splice(index, 1);
    if (moved === undefined) return;
    ids.splice(index + by, 0, moved);
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      await withReauth(() => reorderCategories(parentId, ids));
      await queryClient.invalidateQueries({ queryKey: catalogKeys.categories.all() });
      setNotice(`Moved ${siblings[index]?.name ?? 'the category'} ${by < 0 ? 'up' : 'down'}.`);
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) setProblem(toProblem(error));
    } finally {
      setBusy(false);
    }
  };

  if (tree.isPending) return <Skeleton className="h-64" />;
  if (tree.isError) return <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />;
  if (tree.data.length === 0) {
    return (
      <EmptyState title={filtered ? 'No categories match these filters' : 'No categories yet'} />
    );
  }

  const renderLevel = (nodes: CategoryTreeNode[], parentId: string | null) => (
    <ul className={parentId === null ? '' : 'ml-6 border-l border-line-200 pl-3'}>
      {nodes.map((node, index) => (
        <li key={node.id}>
          <div className="flex flex-wrap items-center gap-3 border-b border-line-200 py-2 text-sm">
            <Thumb url={node.image?.url} />
            <div className="min-w-0 flex-1">
              <Link to={`/categories/${node.id}`} className="font-semibold text-wine-800">
                {node.name}
              </Link>
              <span className="ml-2 text-ink-600">{productsText(node.productCount)}</span>
            </div>
            <MasterStatusBadge status={node.status} />
            {!node.showInMenu && <Badge tone="muted">Not in menu</Badge>}
            <span className="flex flex-wrap gap-1">
              {canReorder && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Move ${node.name} up`}
                    disabled={busy || index === 0}
                    onClick={() => void move(nodes, parentId, index, -1)}
                  >
                    Up
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Move ${node.name} down`}
                    disabled={busy || index === nodes.length - 1}
                    onClick={() => void move(nodes, parentId, index, 1)}
                  >
                    Down
                  </Button>
                </>
              )}
              {canCreate && node.depth < MAX_CATEGORY_DEPTH && (
                <Link
                  to={`/categories/new?parentId=${node.id}`}
                  aria-label={`Add a sub-category to ${node.name}`}
                  className={buttonClasses({ variant: 'ghost', size: 'sm' })}
                >
                  Add sub-category
                </Link>
              )}
            </span>
          </div>
          {node.children.length > 0 && renderLevel(node.children, node.id)}
        </li>
      ))}
    </ul>
  );

  return (
    <section aria-label="Category tree" className="border border-line-200 bg-white p-4">
      <FormAlert problem={problem} className="mb-3" />
      {notice !== null && (
        <FormAlert tone="success" className="mb-3">
          {notice}
        </FormAlert>
      )}
      {!canReorder && canUpdate && (
        <p className="mb-3 text-sm text-ink-600">Clear the status filter to change the order.</p>
      )}
      {renderLevel(tree.data, null)}
    </section>
  );
}

/** `/categories/new` (optionally `?parentId=`) and `/categories/:categoryId`. */
export function CategoryEditPage() {
  const { categoryId } = useParams();
  const [params] = useSearchParams();
  const category = useQuery({
    queryKey: catalogKeys.categories.detail(categoryId ?? ''),
    queryFn: ({ signal }) => getCategory(categoryId ?? '', signal),
    enabled: categoryId !== undefined,
  });
  const tree = useQuery({
    queryKey: catalogKeys.categories.tree({}),
    queryFn: ({ signal }) => listCategoryTree({}, signal),
    staleTime: STALE.list,
  });
  if ((categoryId !== undefined && category.isPending) || tree.isPending) {
    return <Skeleton className="h-96" />;
  }
  if (category.isError) {
    if (isNotFound(category.error)) return <NotFoundPage />;
    return <ErrorState error={category.error} onRetry={() => void category.refetch()} />;
  }
  if (tree.isError) return <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />;
  return (
    <CategoryForm
      key={categoryId ?? `new-${params.get('parentId') ?? ''}`}
      category={category.data ?? null}
      tree={tree.data}
      parentId={params.get('parentId') ?? ''}
    />
  );
}

const CATEGORY_FIELDS = [
  'name',
  'slug',
  'parentId',
  'description',
  'sortOrder',
  'image.url',
  'image.publicId',
  'bannerImage.url',
  'bannerImage.publicId',
  'seo.title',
  'seo.description',
] as const;

function CategoryForm({
  category,
  tree,
  parentId,
}: {
  category: CategoryDetail | null;
  tree: CategoryTreeNode[];
  parentId: string;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const creating = category === null;
  const canCreate = usePermission('categories.create');
  const canUpdate = usePermission('categories.update');
  const canDelete = usePermission('categories.delete');
  const deleted = category?.deletedAt != null;
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saved, setSaved] = useState<string | null>(
    (location.state as { saved?: string } | null)?.saved ?? null,
  );

  const lock = creating
    ? canCreate
      ? null
      : 'You cannot create categories.'
    : deleted
      ? 'This category is deleted. Restore it to make changes.'
      : canUpdate
        ? null
        : 'You can see this category but not change it.';
  const readOnly = lock !== null;

  // A parent keeps the tree within 3 levels and cannot be the category or one of its children.
  const self = category !== null ? findNode(tree, category.id) : undefined;
  const excluded = category !== null ? subtreeIds(tree, category.id) : new Set<string>();
  const height = self !== undefined ? subtreeHeight(self) : 0;
  const parents = flattenCategoryTree(tree).filter(
    (option) => !excluded.has(option.id) && option.depth + 1 + height <= MAX_CATEGORY_DEPTH,
  );

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<CategoryValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: categoryValues(category, parentId),
  });
  const imageUrl = useWatch({ control, name: 'image.url' });
  const bannerUrl = useWatch({ control, name: 'bannerImage.url' });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: catalogKeys.categories.all() });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setSaved(null);
    try {
      const body = categoryBody(values);
      if (creating) {
        const created = await withReauth(() => createCategory(body));
        refresh();
        void navigate(`/categories/${created.id}`, {
          replace: true,
          state: { saved: 'Category created.' },
        });
        return;
      }
      const updated = await withReauth(() => updateCategory(category.id, body));
      reset(categoryValues(updated));
      refresh();
      setSaved('Changes saved.');
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, CATEGORY_FIELDS));
    }
  });

  const upload = (field: 'image' | 'bannerImage') =>
    canUpdate && !readOnly
      ? {
          purpose: 'CATEGORY_IMAGE' as const,
          onUploaded: (image: { url: string; publicId: string }) => {
            setValue(`${field}.url`, image.url, { shouldDirty: true });
            setValue(`${field}.publicId`, image.publicId, { shouldDirty: true });
          },
        }
      : undefined;

  const childCount = category?.childCount ?? 0;
  const productCount = category?.productCount ?? 0;

  return (
    <>
      <PageHeader
        title={creating ? 'New category' : category.name}
        back={{ to: '/categories', label: 'Categories' }}
        status={
          category !== null ? (
            <MasterStatusBadge status={category.status} deletedAt={category.deletedAt} />
          ) : undefined
        }
        actions={
          category !== null ? (
            <RecordActions
              noun="category"
              name={category.name}
              deleted={deleted}
              allowed={canDelete}
              consequences={[
                'It disappears from the storefront menu and listings.',
                'Only an empty category can be deleted: move its sub-categories and products first.',
              ]}
              onDelete={async () => {
                await deleteCategory(category.id);
                refresh();
                void navigate('/categories', { replace: true });
              }}
              onRestore={async () => {
                await restoreCategory(category.id);
                refresh();
                setSaved('Category restored.');
              }}
              onRestoreFailed={setProblem}
            />
          ) : undefined
        }
      >
        {category !== null && (
          <p className="mt-2 text-sm text-ink-600">
            {category.breadcrumb.map((c) => c.name).join(' › ')} · Level {category.depth} ·{' '}
            {productsText(productCount)} · {childCount} sub-categories
          </p>
        )}
      </PageHeader>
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
                  hint="Unique among categories with the same parent."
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
                <SelectField
                  label="Parent category"
                  error={errors.parentId?.message}
                  {...register('parentId')}
                >
                  <option value="">None (top level)</option>
                  {parents.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </SelectField>
                <TextAreaField
                  label="Description"
                  error={errors.description?.message}
                  {...register('description')}
                />
                <TextField
                  label="Sort order"
                  inputMode="numeric"
                  hint="Lower numbers come first among its siblings."
                  className="max-w-xs"
                  error={errors.sortOrder?.message}
                  {...register('sortOrder')}
                />
                <CheckboxField label="Active (shown on the storefront)" {...register('active')} />
                <CheckboxField label="Show in the storefront menu" {...register('showInMenu')} />
              </div>
            </Card>
            <Card title="Images">
              <div className="space-y-6">
                <ImageFields
                  legend="Image"
                  url={register('image.url')}
                  publicId={register('image.publicId')}
                  errors={errors.image}
                  preview={imageUrl}
                  upload={upload('image')}
                />
                <ImageFields
                  legend="Banner"
                  url={register('bannerImage.url')}
                  publicId={register('bannerImage.publicId')}
                  errors={errors.bannerImage}
                  preview={bannerUrl}
                  upload={upload('bannerImage')}
                />
              </div>
            </Card>
            <SeoCard
              title={register('seo.title')}
              description={register('seo.description')}
              errors={errors.seo}
            />
          </fieldset>
          {!readOnly && (
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : creating ? 'Create category' : 'Save changes'}
            </Button>
          )}
        </form>
        {category !== null && !deleted && <CategoryAttributesCard categoryId={category.id} />}
      </div>
    </>
  );
}

/** Attribute rules: inherited ones (read-only here) and this category's own, in order. */
function CategoryAttributesCard({ categoryId }: { categoryId: string }) {
  const rules = useQuery({
    queryKey: catalogKeys.categories.attributes(categoryId),
    queryFn: ({ signal }) => getCategoryAttributes(categoryId, signal),
  });
  return (
    <Card title="Attributes">
      {rules.isPending ? (
        <Skeleton className="h-32" />
      ) : rules.isError ? (
        <ErrorState error={rules.error} onRetry={() => void rules.refetch()} />
      ) : (
        <RuleEditor key={categoryId} categoryId={categoryId} rules={rules.data.attributes} />
      )}
    </Card>
  );
}

type OwnRule = {
  attributeId: string;
  name: string;
  code: string;
  isVariantAxis: boolean;
  isRequired: boolean;
  isVariantAxisDefault: boolean;
  inheritToChildren: boolean;
};

const ownRules = (rules: CategoryAttributeRule[]): OwnRule[] =>
  rules
    .filter((r) => r.inheritedFrom === null)
    .map((r) => ({
      attributeId: r.attributeId,
      name: r.attribute.name,
      code: r.attribute.code,
      isVariantAxis: r.attribute.isVariantAxis,
      isRequired: r.isRequired,
      isVariantAxisDefault: r.isVariantAxisDefault,
      inheritToChildren: r.inheritToChildren,
    }));

function RuleEditor({ categoryId, rules }: { categoryId: string; rules: CategoryAttributeRule[] }) {
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const canEdit = usePermission('categories.update');
  const canListAttributes = usePermission('attributes.view');
  const inherited = rules.filter((r) => r.inheritedFrom !== null);
  const [own, setOwn] = useState<OwnRule[]>(() => ownRules(rules));
  const [choice, setChoice] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [notice, setNotice] = useState<{ text: string; warnings: string[] } | null>(null);

  const attributes = useQuery({
    queryKey: catalogKeys.attributes.list({ status: 'ACTIVE', limit: 100 }),
    queryFn: ({ signal }) => listAttributes({ status: 'ACTIVE', limit: 100 }, signal),
    enabled: canEdit && canListAttributes,
    staleTime: STALE.list,
  });
  const available = (attributes.data?.items ?? []).filter(
    (a) => !own.some((r) => r.attributeId === a.id),
  );

  const change = (index: number, patch: Partial<OwnRule>) =>
    setOwn((current) => current.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const move = (index: number, by: -1 | 1) =>
    setOwn((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      if (item !== undefined) next.splice(index + by, 0, item);
      return next;
    });
  const add = () => {
    const attribute = available.find((a) => a.id === choice);
    if (attribute === undefined) return;
    setOwn((current) => [
      ...current,
      {
        attributeId: attribute.id,
        name: attribute.name,
        code: attribute.code,
        isVariantAxis: attribute.isVariantAxis,
        isRequired: false,
        isVariantAxisDefault: false,
        inheritToChildren: true,
      },
    ]);
    setChoice('');
  };
  const save = async () => {
    setSaving(true);
    setProblem(null);
    setNotice(null);
    try {
      const result = await withReauth(() =>
        setCategoryAttributes(
          categoryId,
          own.map((r, index) => ({
            attributeId: r.attributeId,
            isRequired: r.isRequired,
            isVariantAxisDefault: r.isVariantAxis && r.isVariantAxisDefault,
            inheritToChildren: r.inheritToChildren,
            sortOrder: index,
          })),
        ),
      );
      setOwn(ownRules(result.attributes));
      queryClient.setQueryData(catalogKeys.categories.attributes(categoryId), {
        categoryId,
        attributes: result.attributes,
      });
      setNotice({
        text: 'Attributes saved.',
        warnings: (result.warnings ?? []).map((w) => w.message),
      });
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) setProblem(toProblem(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <FormAlert problem={problem} />
      {notice !== null && (
        <FormAlert tone="success">
          {notice.text}
          {notice.warnings.map((w) => (
            <span key={w} className="mt-1 block">
              {w}
            </span>
          ))}
        </FormAlert>
      )}
      {inherited.length > 0 && (
        <div>
          <h3 className="mb-2 text-base font-semibold">From parent categories</h3>
          <ul className="space-y-1 text-sm">
            {inherited.map((r) => (
              <li key={r.attributeId}>
                {r.attribute.name}
                <span className="text-ink-600">
                  {' '}
                  — from {r.inheritedFrom?.name}
                  {r.isRequired ? ', required' : ''}
                  {r.isVariantAxisDefault ? ', variant axis' : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <h3 className="text-base font-semibold">Set on this category</h3>
      {own.length === 0 ? (
        <p className="text-sm text-ink-600">No attributes are set on this category.</p>
      ) : (
        <TableWrap label="Attributes of this category">
          <thead>
            <tr>
              <th className={th}>Attribute</th>
              <th className={th}>Required</th>
              <th className={th}>Variant axis</th>
              <th className={th}>Sub-categories</th>
              {canEdit && <th className={th}>Order</th>}
            </tr>
          </thead>
          <tbody>
            {own.map((rule, index) => (
              <tr key={rule.attributeId}>
                <td className={td}>
                  {rule.name}
                  <div className="text-ink-600">{rule.code}</div>
                </td>
                <td className={td}>
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-wine-700"
                    aria-label={`${rule.name}: required`}
                    checked={rule.isRequired}
                    disabled={!canEdit}
                    onChange={(e) => change(index, { isRequired: e.target.checked })}
                  />
                </td>
                <td className={td}>
                  {rule.isVariantAxis ? (
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-wine-700"
                      aria-label={`${rule.name}: variant axis by default`}
                      checked={rule.isVariantAxisDefault}
                      disabled={!canEdit}
                      onChange={(e) => change(index, { isVariantAxisDefault: e.target.checked })}
                    />
                  ) : (
                    <span className="text-ink-600">—</span>
                  )}
                </td>
                <td className={td}>
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-wine-700"
                    aria-label={`${rule.name}: applies to sub-categories`}
                    checked={rule.inheritToChildren}
                    disabled={!canEdit}
                    onChange={(e) => change(index, { inheritToChildren: e.target.checked })}
                  />
                </td>
                {canEdit && (
                  <td className={td}>
                    <span className="flex flex-wrap gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Move ${rule.name} up`}
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                      >
                        Up
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Move ${rule.name} down`}
                        disabled={index === own.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        Down
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${rule.name}`}
                        onClick={() => setOwn((c) => c.filter((_, i) => i !== index))}
                      >
                        Remove
                      </Button>
                    </span>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      {canEdit && (
        <>
          {canListAttributes ? (
            <div className="flex flex-wrap items-end gap-3">
              <SelectField
                label="Add an attribute"
                className="min-w-64"
                value={choice}
                onChange={(e) => setChoice(e.target.value)}
              >
                <option value="">Choose…</option>
                {available.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </SelectField>
              <Button variant="secondary" size="sm" disabled={choice === ''} onClick={add}>
                Add
              </Button>
            </div>
          ) : (
            <p className="text-sm text-ink-600">
              You need permission to view attributes to add one here.
            </p>
          )}
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? 'Saving…' : 'Save attributes'}
          </Button>
        </>
      )}
    </div>
  );
}
