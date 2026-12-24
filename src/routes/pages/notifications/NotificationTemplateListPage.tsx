import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';

import { PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { buttonClasses } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  CHANNEL_LABELS,
  channelLabel,
  EVENT_LABELS,
  eventLabel,
  listTemplates,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_EVENTS,
  notificationKeys,
  TemplateStatusBadge,
  type TemplateListQuery,
} from '@/features/notifications';
import { STALE } from '@/lib/apiClient';
import { formatDate } from '@/lib/dates';

import { hrefWith, inputClass, pick } from './listParams';
import { NotificationTabs } from './NotificationTabs';

const BASE = '/notifications/templates';

const countText = (n: number) => `${n} ${n === 1 ? 'template' : 'templates'}`;

/** Only values the API accepts go into the query; anything else in the address is ignored. */
function readQuery(params: URLSearchParams): TemplateListQuery {
  const event = pick(NOTIFICATION_EVENTS, params.get('event'));
  const channel = pick(NOTIFICATION_CHANNELS, params.get('channel'));
  return {
    page: Math.max(1, Math.floor(Number(params.get('page'))) || 1),
    ...(event !== undefined ? { event } : {}),
    ...(channel !== undefined ? { channel } : {}),
  };
}

/** `/notifications/templates` — 25 a page, filtered by event and channel (ADMIN_SITEMAP A-35). */
export function NotificationTemplateListPage() {
  const [params, setParams] = useSearchParams();
  const query = readQuery(params);
  const templates = useQuery({
    queryKey: notificationKeys.templateList(query),
    queryFn: ({ signal }) => listTemplates(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });
  const filtered = query.event !== undefined || query.channel !== undefined;
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value === '') next.delete(key);
    else next.set(key, value);
    next.delete('page');
    setParams(next);
  };

  return (
    <>
      <PageHeader title="Notification templates" />
      <NotificationTabs />
      <form
        role="search"
        aria-label="Filter templates"
        onSubmit={(event) => event.preventDefault()}
        className="mb-4 flex flex-wrap items-end gap-3"
      >
        <label className="flex max-w-full flex-col gap-1 text-sm">
          Event
          <select
            value={query.event ?? ''}
            onChange={(event) => update('event', event.target.value)}
            className={`${inputClass} max-w-full`}
          >
            <option value="">All events</option>
            {NOTIFICATION_EVENTS.map((e) => (
              <option key={e} value={e}>
                {EVENT_LABELS[e]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Channel
          <select
            value={query.channel ?? ''}
            onChange={(event) => update('channel', event.target.value)}
            className={inputClass}
          >
            <option value="">All channels</option>
            {NOTIFICATION_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        {filtered && (
          <Link to={BASE} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
            Clear filters
          </Link>
        )}
      </form>

      {templates.isPending ? (
        <Skeleton className="h-64" />
      ) : templates.isError ? (
        <ErrorState error={templates.error} onRetry={() => void templates.refetch()} />
      ) : templates.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No templates match these filters' : 'No templates yet'}>
          {filtered ? 'Try another event or channel.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {countText(templates.data.meta?.totalItems ?? templates.data.items.length)}
          </p>
          <TableWrap label="Notification templates">
            <thead>
              <tr>
                <th className={th}>Template</th>
                <th className={th}>Event</th>
                <th className={th}>Channel</th>
                <th className={th}>Language</th>
                <th className={th}>Status</th>
                <th className={th}>Version</th>
                <th className={th}>Last changed</th>
              </tr>
            </thead>
            <tbody>
              {templates.data.items.map((t) => (
                <tr key={t.id}>
                  <td className={td}>
                    <Link
                      to={`${BASE}/${t.id}`}
                      state={{ listSearch: params.toString() }}
                      className="font-semibold text-wine-800"
                    >
                      {t.name}
                    </Link>
                  </td>
                  <td className={td}>{eventLabel(t.event)}</td>
                  <td className={td}>{channelLabel(t.channel)}</td>
                  <td className={td}>{t.locale}</td>
                  <td className={td}>
                    <TemplateStatusBadge status={t.status} />
                  </td>
                  <td className={td}>{t.version}</td>
                  <td className={td}>{formatDate(t.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination
            page={query.page}
            totalPages={templates.data.meta?.totalPages ?? 1}
            hrefFor={(n) => hrefWith(BASE, params, { page: String(n) })}
          />
        </>
      )}
    </>
  );
}
