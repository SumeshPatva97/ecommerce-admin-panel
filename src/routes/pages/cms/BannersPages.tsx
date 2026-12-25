import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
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
import { Thumb, useListParams } from '@/features/catalog';
import {
  BANNER_PLACEMENTS,
  BANNER_STATES,
  bannerBody,
  bannerSchema,
  BannerStateBadge,
  bannerValues,
  CategoryField,
  CmsImageField,
  cmsKeys,
  CmsTabs,
  createBanner,
  deleteBanner,
  getBanner,
  ListFilters,
  listBanners,
  MoveButtons,
  placementLabel,
  readBannerState,
  readPlacement,
  reorderChanges,
  updateBanner,
  type Banner,
  type BannerValues,
} from '@/features/cms';
import { isNotFound, STALE } from '@/lib/apiClient';
import { formatDateTime } from '@/lib/dates';
import { applyApiError, toProblem, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';
import { forgetDeleted } from '@/lib/queryCache';

import { NotFoundPage } from '../ErrorPages';

/** The storefront design shows at most this many hero slides at once (D-18). */
const MAX_LIVE_HERO = 3;

function scheduleText(banner: Banner): string {
  const from = banner.startsAt === null ? 'Now' : formatDateTime(banner.startsAt);
  const until = banner.endsAt === null ? 'no end' : formatDateTime(banner.endsAt);
  return `${from} – ${until}`;
}

/** `/banners` — the Banners tab of Banners & CMS. */
export function BannersListPage() {
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const { page, filters, update, hrefFor, filtered } = useListParams('/banners', [
    'placement',
    'state',
  ]);
  const placement = readPlacement(filters.placement);
  const state = readBannerState(filters.state);
  const canCreate = usePermission('banners.create');
  const canUpdate = usePermission('banners.update');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const query = {
    page,
    ...(placement !== undefined ? { placement } : {}),
    ...(state !== undefined ? { state } : {}),
  };
  const banners = useQuery({
    queryKey: cmsKeys.banners.list(query),
    queryFn: ({ signal }) => listBanners(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      const message = await work();
      await queryClient.invalidateQueries({ queryKey: cmsKeys.banners.all() });
      setNotice(message);
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) setProblem(toProblem(error));
    } finally {
      setBusy(false);
    }
  };
  const name = (b: Banner) => b.title ?? b.image.altText ?? 'banner';
  const toggle = (b: Banner) =>
    run(async () => {
      const next = b.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await withReauth(() => updateBanner(b.id, { status: next }));
      return `${name(b)} is now ${next === 'ACTIVE' ? 'active' : 'inactive'}.`;
    });
  const move = (rows: Banner[], index: number, by: -1 | 1) =>
    run(async () => {
      for (const change of reorderChanges(rows, index, by)) {
        await withReauth(() => updateBanner(change.id, { sortOrder: change.sortOrder }));
      }
      return `Moved ${name(rows[index]!)} ${by < 0 ? 'up' : 'down'}.`;
    });

  const items = banners.data?.items ?? [];
  const totalPages = banners.data?.meta?.totalPages ?? 1;
  // The order is per placement, so it can be changed when one whole placement is listed.
  const canReorder = canUpdate && placement !== undefined && state === undefined && totalPages <= 1;
  const liveHero = items.filter((b) => b.placement === 'HOME_HERO' && b.state === 'LIVE').length;

  return (
    <>
      <PageHeader
        title="Banners & CMS"
        actions={
          canCreate ? (
            <Link to="/banners/new" className={buttonClasses({ size: 'sm' })}>
              New banner
            </Link>
          ) : undefined
        }
      />
      <CmsTabs />
      <ListFilters
        label="Filter banners"
        onChange={update}
        selects={[
          {
            name: 'placement',
            label: 'Placement',
            value: placement ?? '',
            options: [...BANNER_PLACEMENTS],
          },
          { name: 'state', label: 'State', value: state ?? '', options: [...BANNER_STATES] },
        ]}
      />
      <FormAlert problem={problem} className="mb-4" />
      {notice !== null && (
        <FormAlert tone="success" className="mb-4">
          {notice}
        </FormAlert>
      )}
      {liveHero > MAX_LIVE_HERO && (
        <FormAlert tone="info" className="mb-4">
          {liveHero} home hero banners are live. The shop shows at most {MAX_LIVE_HERO} at the same
          time; deactivate or reschedule some.
        </FormAlert>
      )}
      {canUpdate && !canReorder && items.length > 1 && (
        <p className="mb-2 text-sm text-ink-600">
          To change the order, choose one placement and no state.
        </p>
      )}
      {banners.isPending ? (
        <Skeleton className="h-64" />
      ) : banners.isError ? (
        <ErrorState error={banners.error} onRetry={() => void banners.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState title={filtered ? 'No banners match these filters' : 'No banners yet'}>
          {filtered ? 'Try other filters.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {banners.data.meta?.totalItems ?? items.length} banners
          </p>
          <TableWrap label="Banners">
            <thead>
              <tr>
                <th className={th}>Banner</th>
                <th className={th}>Placement</th>
                <th className={th}>Schedule</th>
                <th className={th}>Order</th>
                <th className={th}>State</th>
                {canUpdate && <th className={th}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((banner, index) => (
                <tr key={banner.id}>
                  <td className={td}>
                    <div className="flex items-center gap-3">
                      <Thumb url={banner.image.desktopUrl} />
                      <Link
                        to={`/banners/${banner.id}`}
                        className="min-w-0 break-words font-semibold text-wine-800"
                      >
                        {name(banner)}
                      </Link>
                    </div>
                  </td>
                  <td className={td}>{placementLabel(banner.placement)}</td>
                  <td className={td}>{scheduleText(banner)}</td>
                  <td className={td}>{banner.sortOrder}</td>
                  <td className={td}>
                    <BannerStateBadge state={banner.state} />
                  </td>
                  {canUpdate && (
                    <td className={td}>
                      <span className="flex flex-wrap gap-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          aria-label={`${banner.status === 'ACTIVE' ? 'Deactivate' : 'Activate'} ${name(banner)}`}
                          onClick={() => void toggle(banner)}
                        >
                          {banner.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </Button>
                        {canReorder && (
                          <MoveButtons
                            name={name(banner)}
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

/** `/banners/new` and `/banners/:bannerId`. */
export function BannerEditPage() {
  const { bannerId } = useParams();
  const banner = useQuery({
    queryKey: cmsKeys.banners.detail(bannerId ?? ''),
    queryFn: ({ signal }) => getBanner(bannerId ?? '', signal),
    enabled: bannerId !== undefined,
  });
  if (bannerId !== undefined && banner.isPending) return <Skeleton className="h-96" />;
  if (banner.isError) {
    if (isNotFound(banner.error)) return <NotFoundPage />;
    return <ErrorState error={banner.error} onRetry={() => void banner.refetch()} />;
  }
  return <BannerForm key={bannerId ?? 'new'} banner={banner.data ?? null} />;
}

const BANNER_FIELDS = [
  'placement',
  'title',
  'desktopImageUrl',
  'mobileImageUrl',
  'altText',
  'ctaHref',
  'categoryId',
  'startsAt',
  'endsAt',
  'sortOrder',
  'active',
] as const;

function BannerForm({ banner }: { banner: Banner | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const creating = banner === null;
  const canCreate = usePermission('banners.create');
  const canUpdate = usePermission('banners.update');
  const canDelete = usePermission('banners.delete');
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saved, setSaved] = useState<string | null>(
    (location.state as { saved?: string } | null)?.saved ?? null,
  );
  const [confirming, setConfirming] = useState(false);
  const [toggling, setToggling] = useState(false);

  const lock = creating
    ? canCreate
      ? null
      : 'You cannot create banners.'
    : canUpdate
      ? null
      : 'You can see this banner but not change it.';
  const readOnly = lock !== null;

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<BannerValues>({
    resolver: zodResolver(bannerSchema),
    defaultValues: bannerValues(banner),
  });
  const [placement, desktopUrl, mobileUrl, categoryId] = useWatch({
    control,
    name: ['placement', 'desktopImageUrl', 'mobileImageUrl', 'categoryId'],
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: cmsKeys.banners.all() });
  const upload = (field: 'desktopImageUrl' | 'mobileImageUrl') =>
    readOnly
      ? undefined
      : {
          purpose: 'BANNER' as const,
          onUploaded: (url: string) => setValue(field, url, { shouldDirty: true }),
        };

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setSaved(null);
    try {
      const body = bannerBody(values);
      if (creating) {
        const created = await withReauth(() => createBanner(body));
        refresh();
        void navigate(`/banners/${created.id}`, {
          replace: true,
          state: { saved: 'Banner created.' },
        });
        return;
      }
      reset(bannerValues(await withReauth(() => updateBanner(banner.id, body))));
      refresh();
      setSaved('Changes saved.');
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, BANNER_FIELDS, { status: 'active' }));
    }
  });

  const toggle = async () => {
    if (banner === null) return;
    const next = banner.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setToggling(true);
    setProblem(null);
    setSaved(null);
    try {
      const updated = await withReauth(() => updateBanner(banner.id, { status: next }));
      queryClient.setQueryData(cmsKeys.banners.detail(banner.id), updated);
      setValue('active', updated.status === 'ACTIVE');
      refresh();
      setSaved(next === 'ACTIVE' ? 'Banner activated.' : 'Banner deactivated.');
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) setProblem(toProblem(error));
    } finally {
      setToggling(false);
    }
  };

  const title = creating ? 'New banner' : (banner.title ?? banner.image.altText ?? 'Banner');
  return (
    <>
      <PageHeader
        title={title}
        back={{ to: '/banners', label: 'Banners' }}
        status={banner !== null ? <BannerStateBadge state={banner.state} /> : undefined}
        actions={
          banner !== null && (canUpdate || canDelete) ? (
            <>
              {canUpdate && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={toggling}
                  onClick={() => void toggle()}
                >
                  {toggling ? 'Saving…' : banner.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                </Button>
              )}
              {canDelete && (
                <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
                  Delete banner
                </Button>
              )}
            </>
          ) : undefined
        }
      />
      {confirming && banner !== null && (
        <ConfirmDialog
          title={`Delete ${title}?`}
          consequences={[
            'It disappears from the storefront.',
            'This cannot be undone. A copy is kept in the audit log.',
          ]}
          confirmLabel="Delete banner"
          danger
          onClose={() => setConfirming(false)}
          onConfirm={async () => {
            await withReauth(() => deleteBanner(banner.id));
            await navigate('/banners', { replace: true });
            forgetDeleted(
              queryClient,
              [...cmsKeys.banners.all(), 'list'],
              cmsKeys.banners.detail(banner.id),
            );
          }}
        />
      )}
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
              <SelectField
                label="Placement"
                required
                error={errors.placement?.message}
                {...register('placement')}
              >
                {BANNER_PLACEMENTS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </SelectField>
              {placement === 'ANNOUNCEMENT' && (
                <p className="text-[13px] text-ink-600">
                  The API needs an image for every banner, also for the announcement bar.
                </p>
              )}
              <TextField
                label="Title"
                maxLength={150}
                hint="Shown on the banner where the design has room for it."
                error={errors.title?.message}
                {...register('title')}
              />
              <TextField
                label="Link"
                inputMode="url"
                maxLength={500}
                placeholder="/collections/bridal"
                hint="A shop path such as /collections/bridal, or an https:// address of the shop."
                error={errors.ctaHref?.message}
                {...register('ctaHref')}
              />
              {(placement === 'CATEGORY_TOP' || categoryId !== '') && (
                <CategoryField
                  field={register('categoryId')}
                  current={categoryId}
                  error={errors.categoryId?.message}
                  hint="The category page that shows this banner."
                />
              )}
            </div>
          </Card>
          <Card title="Images">
            <div className="space-y-6">
              <CmsImageField
                label="Desktop image"
                required
                field={register('desktopImageUrl')}
                preview={desktopUrl}
                error={errors.desktopImageUrl?.message}
                upload={upload('desktopImageUrl')}
              />
              <CmsImageField
                label="Mobile image"
                field={register('mobileImageUrl')}
                preview={mobileUrl}
                hint="Shown on phones. Empty uses the desktop image."
                error={errors.mobileImageUrl?.message}
                upload={upload('mobileImageUrl')}
              />
              <TextField
                label="Alt text"
                required
                maxLength={200}
                hint="Describe the image for people who cannot see it."
                error={errors.altText?.message}
                {...register('altText')}
              />
            </div>
          </Card>
          <Card title="Schedule and order">
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Starts"
                  type="datetime-local"
                  hint="Empty starts now."
                  error={errors.startsAt?.message}
                  {...register('startsAt')}
                />
                <TextField
                  label="Ends"
                  type="datetime-local"
                  hint="Empty never ends."
                  error={errors.endsAt?.message}
                  {...register('endsAt')}
                />
              </div>
              <p className="text-[13px] text-ink-600">
                Times are in this computer&apos;s time zone.
              </p>
              <TextField
                label="Sort order"
                required
                inputMode="numeric"
                hint="Lower numbers come first within a placement."
                className="max-w-xs"
                error={errors.sortOrder?.message}
                {...register('sortOrder')}
              />
              <CheckboxField label="Active (shown while scheduled)" {...register('active')} />
            </div>
          </Card>
        </fieldset>
        {!readOnly && (
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : creating ? 'Create banner' : 'Save changes'}
          </Button>
        )}
      </form>
    </>
  );
}
