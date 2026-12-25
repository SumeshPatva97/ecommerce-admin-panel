import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { CheckboxField, TextField } from '@/components/ui/Field';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { SeoCard, useListParams } from '@/features/catalog';
import {
  cmsKeys,
  CmsTabs,
  createPage,
  deletePage,
  getPage,
  ListFilters,
  listPages,
  PAGE_STATUSES,
  PAGE_TYPES,
  pageBody,
  pageSchema,
  PageStatusBadge,
  pageValues,
  readPageStatus,
  RichTextEditor,
  STOREFRONT_PAGE_SLUGS,
  updatePage,
  type CmsPage,
  type PageValues,
} from '@/features/cms';
import { LargerScreenNotice } from '@/features/staff';
import { isNotFound, STALE } from '@/lib/apiClient';
import { formatDateTime } from '@/lib/dates';
import { applyApiError, toProblem, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';
import { forgetDeleted } from '@/lib/queryCache';

import { NotFoundPage } from '../ErrorPages';

/** `/cms/pages` — the Pages tab of Banners & CMS. */
export function CmsPagesListPage() {
  const { page, q, filters, update, hrefFor, filtered } = useListParams('/cms/pages', ['status']);
  const status = readPageStatus(filters.status);
  const canCreate = usePermission('cms.create');
  const query = {
    page,
    ...(q !== '' ? { q } : {}),
    ...(status !== undefined ? { status } : {}),
  };
  const pages = useQuery({
    queryKey: cmsKeys.pages.list(query),
    queryFn: ({ signal }) => listPages(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Banners & CMS"
        actions={
          canCreate ? (
            <Link to="/cms/pages/new" className={buttonClasses({ size: 'sm' })}>
              New page
            </Link>
          ) : undefined
        }
      />
      <CmsTabs />
      <ListFilters
        label="Filter pages"
        onChange={update}
        search={{ value: q, placeholder: 'Title or slug' }}
        selects={[
          { name: 'status', label: 'Status', value: status ?? '', options: [...PAGE_STATUSES] },
        ]}
      />
      {pages.isPending ? (
        <Skeleton className="h-64" />
      ) : pages.isError ? (
        <ErrorState error={pages.error} onRetry={() => void pages.refetch()} />
      ) : pages.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No pages match these filters' : 'No pages yet'}>
          {filtered
            ? 'Try another search or clear the filters.'
            : 'The shop links to pages such as about-us, faq and terms-and-conditions.'}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {pages.data.meta?.totalItems ?? pages.data.items.length} pages
          </p>
          <TableWrap label="Pages">
            <thead>
              <tr>
                <th className={th}>Page</th>
                <th className={th}>Type</th>
                <th className={th}>Status</th>
                <th className={th}>Last change</th>
              </tr>
            </thead>
            <tbody>
              {pages.data.items.map((cmsPage) => (
                <tr key={cmsPage.id}>
                  <td className={td}>
                    <Link to={`/cms/pages/${cmsPage.id}`} className="font-semibold text-wine-800">
                      {cmsPage.title}
                    </Link>
                    <div className="break-all text-ink-600">/pages/{cmsPage.slug}</div>
                  </td>
                  <td className={td}>{cmsPage.pageType}</td>
                  <td className={td}>
                    <PageStatusBadge status={cmsPage.status} />
                  </td>
                  <td className={td}>{formatDateTime(cmsPage.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination page={page} totalPages={pages.data.meta?.totalPages ?? 1} hrefFor={hrefFor} />
        </>
      )}
    </>
  );
}

/** `/cms/pages/new` and `/cms/pages/:pageId`. */
export function CmsPageEditPage() {
  const { pageId } = useParams();
  const cmsPage = useQuery({
    queryKey: cmsKeys.pages.detail(pageId ?? ''),
    queryFn: ({ signal }) => getPage(pageId ?? '', signal),
    enabled: pageId !== undefined,
  });
  if (pageId !== undefined && cmsPage.isPending) return <Skeleton className="h-96" />;
  if (cmsPage.isError) {
    if (isNotFound(cmsPage.error)) return <NotFoundPage />;
    return <ErrorState error={cmsPage.error} onRetry={() => void cmsPage.refetch()} />;
  }
  return <PageForm key={pageId ?? 'new'} cmsPage={cmsPage.data ?? null} />;
}

const PAGE_FIELDS = [
  'title',
  'slug',
  'pageType',
  'bodyHtml',
  'seo.title',
  'seo.description',
] as const;

function PageForm({ cmsPage }: { cmsPage: CmsPage | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const slugListId = useId();
  const typeListId = useId();
  const creating = cmsPage === null;
  const canCreate = usePermission('cms.create');
  const canUpdate = usePermission('cms.update');
  const canDelete = usePermission('cms.delete');
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saved, setSaved] = useState<string | null>(
    (location.state as { saved?: string } | null)?.saved ?? null,
  );
  const [confirming, setConfirming] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const lock = creating
    ? canCreate
      ? null
      : 'You cannot create pages.'
    : canUpdate
      ? null
      : 'You can see this page but not change it.';
  const readOnly = lock !== null;

  const {
    register,
    handleSubmit,
    setError,
    reset,
    control,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<PageValues>({
    resolver: zodResolver(pageSchema),
    defaultValues: pageValues(cmsPage),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: cmsKeys.pages.all() });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setSaved(null);
    try {
      const body = pageBody(values, creating);
      if (creating) {
        const created = await withReauth(() => createPage(body));
        refresh();
        void navigate(`/cms/pages/${created.id}`, {
          replace: true,
          state: { saved: created.status === 'PUBLISHED' ? 'Page published.' : 'Draft saved.' },
        });
        return;
      }
      const updated = await withReauth(() => updatePage(cmsPage.id, body));
      queryClient.setQueryData(cmsKeys.pages.detail(cmsPage.id), updated);
      reset(pageValues(updated));
      refresh();
      setSaved('Changes saved.');
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, PAGE_FIELDS));
    }
  });

  const setStatus = async () => {
    if (cmsPage === null) return;
    const next = cmsPage.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
    setPublishing(true);
    setProblem(null);
    setSaved(null);
    try {
      const updated = await withReauth(() => updatePage(cmsPage.id, { status: next }));
      queryClient.setQueryData(cmsKeys.pages.detail(cmsPage.id), updated);
      refresh();
      setSaved(next === 'PUBLISHED' ? 'Page published.' : 'Page unpublished. It is a draft now.');
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) setProblem(toProblem(error));
    } finally {
      setPublishing(false);
    }
  };

  const published = cmsPage?.status === 'PUBLISHED';
  return (
    <>
      <PageHeader
        title={creating ? 'New page' : cmsPage.title}
        back={{ to: '/cms/pages', label: 'Pages' }}
        status={cmsPage !== null ? <PageStatusBadge status={cmsPage.status} /> : undefined}
        actions={
          cmsPage !== null && (canUpdate || canDelete) ? (
            <>
              {canUpdate && (
                <Button
                  size="sm"
                  variant={published ? 'secondary' : 'primary'}
                  disabled={publishing || isDirty}
                  onClick={() => void setStatus()}
                >
                  {publishing ? 'Saving…' : published ? 'Unpublish' : 'Publish'}
                </Button>
              )}
              {canDelete && (
                <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
                  Delete page
                </Button>
              )}
            </>
          ) : undefined
        }
      >
        {cmsPage !== null && (
          <p className="mt-2 text-sm text-ink-600">
            /pages/{cmsPage.slug} · version {cmsPage.version} · last change{' '}
            {formatDateTime(cmsPage.updatedAt)}
            {canUpdate && isDirty && ' · Save your changes before publishing.'}
          </p>
        )}
      </PageHeader>
      {confirming && cmsPage !== null && (
        <ConfirmDialog
          title={`Delete ${cmsPage.title}?`}
          consequences={[
            'It disappears from the storefront and from this list.',
            `The address /pages/${cmsPage.slug} stays taken; a new page cannot use it.`,
            'It cannot be restored here. The change is kept in the audit log.',
          ]}
          confirmLabel="Delete page"
          danger
          onClose={() => setConfirming(false)}
          onConfirm={async () => {
            await withReauth(() => deletePage(cmsPage.id));
            await navigate('/cms/pages', { replace: true });
            forgetDeleted(
              queryClient,
              [...cmsKeys.pages.all(), 'list'],
              cmsKeys.pages.detail(cmsPage.id),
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
                label="Title"
                required
                maxLength={200}
                error={errors.title?.message}
                {...register('title')}
              />
              <TextField
                label="Slug"
                required
                list={slugListId}
                hint={
                  published
                    ? 'The page address is /pages/<slug>. Changing it breaks links to the page.'
                    : 'The page address is /pages/<slug>, e.g. about-us or terms-and-conditions.'
                }
                error={errors.slug?.message}
                {...register('slug')}
              />
              <datalist id={slugListId}>
                {STOREFRONT_PAGE_SLUGS.map((slug) => (
                  <option key={slug} value={slug} />
                ))}
              </datalist>
              <TextField
                label="Page type"
                required
                list={typeListId}
                hint="Capital letters and underscores, e.g. POLICY."
                className="max-w-xs"
                error={errors.pageType?.message}
                {...register('pageType')}
              />
              <datalist id={typeListId}>
                {PAGE_TYPES.map((type) => (
                  <option key={type} value={type} />
                ))}
              </datalist>
              {creating && <CheckboxField label="Publish now" {...register('publish')} />}
            </div>
          </Card>
          <Card title="Content">
            <Controller
              control={control}
              name="bodyHtml"
              render={({ field, fieldState }) => (
                <RichTextEditor
                  label="Page text"
                  value={field.value}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                  disabled={readOnly}
                  canUpload={canUpdate && !readOnly}
                />
              )}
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
            {isSubmitting ? 'Saving…' : creating ? 'Create page' : 'Save changes'}
          </Button>
        )}
      </form>
    </>
  );
}
