import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { CheckboxField, SelectField, TextField } from '@/components/ui/Field';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { useListParams } from '@/features/catalog';
import {
  ActiveBadge,
  BLOCK_TYPES,
  blockBody,
  blockSchema,
  blockTypeLabel,
  blockValues,
  CategoryField,
  cmsKeys,
  CmsTabs,
  createBlock,
  deleteBlock,
  getBlock,
  ListFilters,
  listBlocks,
  MoveButtons,
  readBlockType,
  reorderChanges,
  RichTextEditor,
  updateBlock,
  type ActiveStatus,
  type CmsBlock,
  type BlockValues,
} from '@/features/cms';
import { LargerScreenNotice } from '@/features/staff';
import { isNotFound, STALE } from '@/lib/apiClient';
import { cn } from '@/lib/cn';
import { applyApiError, toProblem, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';
import { forgetDeleted } from '@/lib/queryCache';

import { NotFoundPage } from '../ErrorPages';

const TYPE_OPTIONS = BLOCK_TYPES.map((type) => ({ value: type, label: blockTypeLabel(type) }));
const STATUS_OPTIONS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];
const PLACEMENT = /^[a-z0-9_-]{2,50}$/;

/** `/cms/blocks` — the Homepage blocks tab of Banners & CMS. */
export function BlocksListPage() {
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const { page, filters, update, hrefFor, filtered } = useListParams('/cms/blocks', [
    'placement',
    'type',
    'status',
  ]);
  const placementInput = filters.placement?.toLowerCase() ?? '';
  const placement = PLACEMENT.test(placementInput) ? placementInput : undefined;
  const type = readBlockType(filters.type);
  const status: ActiveStatus | undefined =
    filters.status === 'ACTIVE' || filters.status === 'INACTIVE' ? filters.status : undefined;
  const canCreate = usePermission('cms.create');
  const canUpdate = usePermission('cms.update');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const query = {
    page,
    ...(placement !== undefined ? { placement } : {}),
    ...(type !== undefined ? { type } : {}),
    ...(status !== undefined ? { status } : {}),
  };
  const blocks = useQuery({
    queryKey: cmsKeys.blocks.list(query),
    queryFn: ({ signal }) => listBlocks(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      const message = await work();
      await queryClient.invalidateQueries({ queryKey: cmsKeys.blocks.all() });
      setNotice(message);
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) setProblem(toProblem(error));
    } finally {
      setBusy(false);
    }
  };
  const toggle = (b: CmsBlock) =>
    run(async () => {
      const next = b.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await withReauth(() => updateBlock(b.id, { status: next }));
      return next === 'ACTIVE' ? `${b.key} is shown again.` : `${b.key} is hidden.`;
    });
  const move = (rows: CmsBlock[], index: number, by: -1 | 1) =>
    run(async () => {
      for (const change of reorderChanges(rows, index, by)) {
        await withReauth(() => updateBlock(change.id, { sortOrder: change.sortOrder }));
      }
      return `Moved ${rows[index]!.key} ${by < 0 ? 'up' : 'down'}.`;
    });

  const items = blocks.data?.items ?? [];
  const totalPages = blocks.data?.meta?.totalPages ?? 1;
  const canReorder =
    canUpdate &&
    placement !== undefined &&
    type === undefined &&
    status === undefined &&
    totalPages <= 1;

  return (
    <>
      <PageHeader
        title="Banners & CMS"
        actions={
          canCreate ? (
            <Link to="/cms/blocks/new" className={buttonClasses({ size: 'sm' })}>
              New block
            </Link>
          ) : undefined
        }
      />
      <CmsTabs />
      <ListFilters
        label="Filter blocks"
        onChange={update}
        search={{
          name: 'placement',
          label: 'Placement',
          value: placementInput,
          placeholder: 'home',
        }}
        selects={[
          { name: 'type', label: 'Type', value: type ?? '', options: TYPE_OPTIONS },
          { name: 'status', label: 'Status', value: status ?? '', options: STATUS_OPTIONS },
        ]}
      />
      <FormAlert problem={problem} className="mb-4" />
      {notice !== null && (
        <FormAlert tone="success" className="mb-4">
          {notice}
        </FormAlert>
      )}
      {canUpdate && !canReorder && items.length > 1 && (
        <p className="mb-2 text-sm text-ink-600">
          To change the order, enter one placement (for example home) with no other filter.
        </p>
      )}
      {blocks.isPending ? (
        <Skeleton className="h-64" />
      ) : blocks.isError ? (
        <ErrorState error={blocks.error} onRetry={() => void blocks.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState title={filtered ? 'No blocks match these filters' : 'No blocks yet'}>
          {filtered ? 'Try other filters.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {blocks.data.meta?.totalItems ?? items.length} blocks
          </p>
          <TableWrap label="Blocks">
            <thead>
              <tr>
                <th className={th}>Block</th>
                <th className={th}>Type</th>
                <th className={th}>Placement</th>
                <th className={th}>Order</th>
                <th className={th}>Status</th>
                {canUpdate && <th className={th}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((block, index) => (
                <tr key={block.id}>
                  <td className={td}>
                    <Link
                      to={`/cms/blocks/${block.id}`}
                      className="break-all font-semibold text-wine-800"
                    >
                      {block.key}
                    </Link>
                  </td>
                  <td className={td}>{blockTypeLabel(block.type)}</td>
                  <td className={td}>{block.placement}</td>
                  <td className={td}>{block.sortOrder}</td>
                  <td className={td}>
                    <ActiveBadge status={block.status} />
                  </td>
                  {canUpdate && (
                    <td className={td}>
                      <span className="flex flex-wrap gap-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          aria-label={`${block.status === 'ACTIVE' ? 'Hide' : 'Show'} ${block.key}`}
                          onClick={() => void toggle(block)}
                        >
                          {block.status === 'ACTIVE' ? 'Hide' : 'Show'}
                        </Button>
                        {canReorder && (
                          <MoveButtons
                            name={block.key}
                            first={index === 0}
                            last={index === items.length - 1}
                            busy={busy}
                            onMove={(by) => void move(items, index, by)}
                          />
                        )}
                      </span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination page={page} totalPages={totalPages} hrefFor={hrefFor} />
        </>
      )}
    </>
  );
}

/** `/cms/blocks/new` and `/cms/blocks/:blockId`. */
export function BlockEditPage() {
  const { blockId } = useParams();
  const block = useQuery({
    queryKey: cmsKeys.blocks.detail(blockId ?? ''),
    queryFn: ({ signal }) => getBlock(blockId ?? '', signal),
    enabled: blockId !== undefined,
  });
  if (blockId !== undefined && block.isPending) return <Skeleton className="h-96" />;
  if (block.isError) {
    if (isNotFound(block.error)) return <NotFoundPage />;
    return <ErrorState error={block.error} onRetry={() => void block.refetch()} />;
  }
  return <BlockForm key={blockId ?? 'new'} block={block.data ?? null} />;
}

const BLOCK_FIELDS = [
  'key',
  'type',
  'placement',
  'categoryId',
  'sortOrder',
  'active',
  'title',
  'html',
  'json',
] as const;
const BLOCK_ALIASES = {
  status: 'active',
  content: 'json',
  'content.title': 'title',
  'content.html': 'html',
} as const;

function BlockForm({ block }: { block: CmsBlock | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const jsonId = useId();
  const creating = block === null;
  const canCreate = usePermission('cms.create');
  const canUpdate = usePermission('cms.update');
  const canDelete = usePermission('cms.delete');
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saved, setSaved] = useState<string | null>(
    (location.state as { saved?: string } | null)?.saved ?? null,
  );
  const [confirming, setConfirming] = useState(false);

  const lock = creating
    ? canCreate
      ? null
      : 'You cannot create blocks.'
    : canUpdate
      ? null
      : 'You can see this block but not change it.';
  const readOnly = lock !== null;

  const {
    register,
    handleSubmit,
    setError,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<BlockValues>({
    resolver: zodResolver(blockSchema),
    defaultValues: blockValues(block),
  });
  const [type, categoryId] = useWatch({ control, name: ['type', 'categoryId'] });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: cmsKeys.blocks.all() });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setSaved(null);
    try {
      const body = blockBody(values, block?.content);
      if (creating) {
        const created = await withReauth(() => createBlock(body));
        refresh();
        void navigate(`/cms/blocks/${created.id}`, {
          replace: true,
          state: { saved: 'Block created.' },
        });
        return;
      }
      const updated = await withReauth(() => updateBlock(block.id, body));
      queryClient.setQueryData(cmsKeys.blocks.detail(block.id), updated);
      reset(blockValues(updated));
      refresh();
      setSaved('Changes saved.');
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, BLOCK_FIELDS, BLOCK_ALIASES));
    }
  });

  return (
    <>
      <PageHeader
        title={creating ? 'New block' : block.key}
        back={{ to: '/cms/blocks', label: 'Homepage blocks' }}
        status={block !== null ? <ActiveBadge status={block.status} /> : undefined}
        actions={
          block !== null && canDelete ? (
            <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
              Delete block
            </Button>
          ) : undefined
        }
      />
      {confirming && block !== null && (
        <ConfirmDialog
          title={`Delete ${block.key}?`}
          consequences={[
            'It disappears from the storefront.',
            'This cannot be undone. A copy is kept in the audit log.',
          ]}
          confirmLabel="Delete block"
          danger
          onClose={() => setConfirming(false)}
          onConfirm={async () => {
            await withReauth(() => deleteBlock(block.id));
            await navigate('/cms/blocks', { replace: true });
            forgetDeleted(
              queryClient,
              [...cmsKeys.blocks.all(), 'list'],
              cmsKeys.blocks.detail(block.id),
            );
          }}
        />
      )}
      <LargerScreenNotice />
      {lock !== null && (
        <FormAlert tone="info" className="mb-6">
          {lock}
        </FormAlert>
      )}
      <form onSubmit={submit} noValidate className="max-w-4xl space-y-6">
        <FormAlert problem={problem} />
        {saved !== null && <FormAlert tone="success">{saved}</FormAlert>}
        <fieldset disabled={readOnly} className="space-y-6">
          <Card title="Details">
            <div className="space-y-4">
              <TextField
                label="Key"
                required
                maxLength={100}
                hint="A unique name, e.g. home.brand-story."
                error={errors.key?.message}
                {...register('key')}
              />
              <SelectField label="Type" required error={errors.type?.message} {...register('type')}>
                {TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </SelectField>
              <TextField
                label="Placement"
                required
                hint="Where the block belongs, e.g. home."
                className="max-w-xs"
                error={errors.placement?.message}
                {...register('placement')}
              />
              {(type === 'SIZE_GUIDE' || categoryId !== '') && (
                <CategoryField
                  field={register('categoryId')}
                  current={categoryId}
                  error={errors.categoryId?.message}
                  hint="For a size guide: the category it belongs to."
                />
              )}
              <TextField
                label="Sort order"
                required
                inputMode="numeric"
                hint="Lower numbers come first within a placement."
                className="max-w-xs"
                error={errors.sortOrder?.message}
                {...register('sortOrder')}
              />
              <CheckboxField label="Active (shown on the storefront)" {...register('active')} />
            </div>
          </Card>
          <Card title="Content">
            {type === 'RICH_TEXT' ? (
              <div className="space-y-4">
                <TextField
                  label="Heading"
                  maxLength={200}
                  error={errors.title?.message}
                  {...register('title')}
                />
                <Controller
                  control={control}
                  name="html"
                  render={({ field, fieldState }) => (
                    <RichTextEditor
                      label="Block text"
                      value={field.value}
                      onChange={field.onChange}
                      error={fieldState.error?.message}
                      disabled={readOnly}
                      canUpload={canUpdate && !readOnly}
                    />
                  )}
                />
              </div>
            ) : (
              <div>
                <label htmlFor={jsonId} className="mb-1.5 block text-sm font-medium text-ink-900">
                  Content (JSON)
                </label>
                <textarea
                  id={jsonId}
                  rows={14}
                  spellCheck={false}
                  aria-invalid={errors.json !== undefined ? true : undefined}
                  aria-describedby={`${jsonId}-hint${errors.json !== undefined ? ` ${jsonId}-error` : ''}`}
                  className={cn(
                    'w-full rounded-sm border bg-white p-3 font-mono text-sm text-ink-900 disabled:bg-stone-100',
                    errors.json !== undefined ? 'border-danger-600' : 'border-line-400',
                  )}
                  {...register('json')}
                />
                <p id={`${jsonId}-hint`} className="mt-1.5 text-[13px] text-ink-600">
                  A JSON object, at most 64 KB. Links (keys such as href or ctaUrl) must be shop
                  paths or https addresses of the shop; images (image, imageUrl) must be https. Text
                  under keys named html is cleaned like page text.
                </p>
                {errors.json !== undefined && (
                  <p id={`${jsonId}-error`} className="mt-1.5 text-[13px] text-danger-600">
                    {errors.json.message}
                  </p>
                )}
              </div>
            )}
          </Card>
        </fieldset>
        {!readOnly && (
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : creating ? 'Create block' : 'Save changes'}
          </Button>
        )}
      </form>
    </>
  );
}
