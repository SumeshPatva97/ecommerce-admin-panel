import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';

import { PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { buttonClasses } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  CHANNEL_LABELS,
  channelLabel,
  EVENT_LABELS,
  eventLabel,
  listLogs,
  LogDetail,
  LogLinks,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_EVENTS,
  NOTIFICATION_STATUSES,
  notificationKeys,
  NotificationStatusBadge,
  STATUS_LABELS,
  type LogListQuery,
  type Notice,
} from '@/features/notifications';
import { STALE } from '@/lib/apiClient';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/dates';

import { hrefWith, inputClass, pick } from './listParams';
import { NotificationTabs } from './NotificationTabs';

const BASE = '/notifications/logs';
const FILTER_KEYS = ['event', 'channel', 'status', 'recipient', 'orderNumber', 'from', 'to'];
type TextKey = 'recipient' | 'orderNumber' | 'from' | 'to';
type Draft = Record<TextKey, string>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ORDER_NUMBER = /^ORD-\d{6}-\d{5}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const countText = (n: number) => `${n} ${n === 1 ? 'notification' : 'notifications'}`;

/** Only values the API accepts go into the query; anything else in the address is ignored. */
function readQuery(params: URLSearchParams): LogListQuery {
  const event = pick(NOTIFICATION_EVENTS, params.get('event'));
  const channel = pick(NOTIFICATION_CHANNELS, params.get('channel'));
  const status = pick(NOTIFICATION_STATUSES, params.get('status'));
  const recipient = params.get('recipient')?.trim() ?? '';
  const orderNumber = params.get('orderNumber')?.trim().toUpperCase() ?? '';
  const date = (key: 'from' | 'to') => {
    const value = params.get(key)?.trim() ?? '';
    return DATE.test(value) ? { [key]: value } : {};
  };
  return {
    page: Math.max(1, Math.floor(Number(params.get('page'))) || 1),
    ...(event !== undefined ? { event } : {}),
    ...(channel !== undefined ? { channel } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(recipient.length >= 3 ? { recipient: recipient.slice(0, 254) } : {}),
    ...(ORDER_NUMBER.test(orderNumber) ? { orderNumber } : {}),
    ...date('from'),
    ...date('to'),
  };
}

const draftOf = (query: LogListQuery): Draft => ({
  recipient: query.recipient ?? '',
  orderNumber: query.orderNumber ?? '',
  from: query.from ?? '',
  to: query.to ?? '',
});

/**
 * `/notifications/logs` — the delivery log, 25 a page, newest first; filters and the open
 * notification (`log`) live in the address. Recipients arrive masked from the API.
 */
export function NotificationLogListPage() {
  const [params, setParams] = useSearchParams();
  const query = readQuery(params);
  const [draft, setDraft] = useState<Draft>(() => draftOf(query));
  const [draftErrors, setDraftErrors] = useState<Partial<Record<TextKey, string>>>({});
  const [notice, setNotice] = useState<Notice>(null);
  const openId = params.get('log') ?? '';

  const logs = useQuery({
    queryKey: notificationKeys.logList(query),
    queryFn: ({ signal }) => listLogs(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === '') next.delete(key);
      else next.set(key, value);
    }
    next.delete('page');
    next.delete('log');
    setNotice(null);
    setParams(next);
  };
  const submitFilters = (event: FormEvent) => {
    event.preventDefault();
    const values: Draft = {
      recipient: draft.recipient.trim(),
      orderNumber: draft.orderNumber.trim().toUpperCase(),
      from: draft.from.trim(),
      to: draft.to.trim(),
    };
    const errors: Partial<Record<TextKey, string>> = {};
    if (values.recipient !== '' && values.recipient.length < 3) {
      errors.recipient = 'Enter at least 3 characters.';
    }
    if (values.orderNumber !== '' && !ORDER_NUMBER.test(values.orderNumber)) {
      errors.orderNumber = 'Use the full order number, e.g. ORD-261224-00001.';
    }
    if (values.from !== '' && values.to !== '' && values.from > values.to) {
      errors.to = 'The end date is before the start date.';
    }
    setDraftErrors(errors);
    if (Object.keys(errors).length > 0) return;
    update(values);
  };
  const clearFilters = () => {
    setDraft(draftOf({ page: 1 }));
    setDraftErrors({});
    setNotice(null);
    setParams(new URLSearchParams());
  };
  const filtered = FILTER_KEYS.some((key) => params.get(key));
  const detailHref = (id: string) => hrefWith(BASE, params, { log: id });
  const closeHref = hrefWith(BASE, params, { log: '' });
  const open = logs.data?.items.find((l) => l.id === openId);

  const textField = (key: TextKey, label: string, props: object = {}, width = '') => {
    const error = draftErrors[key];
    const errorId = `logs-filter-${key}-error`;
    return (
      <div className="flex max-w-full flex-col gap-1 text-sm">
        <label htmlFor={`logs-filter-${key}`}>{label}</label>
        <input
          id={`logs-filter-${key}`}
          value={draft[key]}
          onChange={(event) => setDraft((d) => ({ ...d, [key]: event.target.value }))}
          aria-invalid={error !== undefined ? true : undefined}
          aria-describedby={error !== undefined ? errorId : undefined}
          {...props}
          className={cn(inputClass, width, error !== undefined && 'border-danger-600')}
        />
        {error !== undefined && (
          <p id={errorId} className="max-w-56 text-[13px] text-danger-600">
            {error}
          </p>
        )}
      </div>
    );
  };
  const select = (
    key: 'event' | 'channel' | 'status',
    label: string,
    all: string,
    options: readonly string[],
    labels: Record<string, string>,
  ) => (
    <label className="flex max-w-full flex-col gap-1 text-sm">
      {label}
      <select
        value={query[key] ?? ''}
        onChange={(event) => update({ [key]: event.target.value })}
        className={cn(inputClass, 'max-w-full')}
      >
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {labels[o]}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <PageHeader title="Notification log" />
      <NotificationTabs />
      <form
        role="search"
        onSubmit={submitFilters}
        noValidate
        className="mb-4 flex flex-wrap items-start gap-3"
        aria-label="Filter notifications"
      >
        {select('event', 'Event', 'All events', NOTIFICATION_EVENTS, EVENT_LABELS)}
        {select('channel', 'Channel', 'All channels', NOTIFICATION_CHANNELS, CHANNEL_LABELS)}
        {select('status', 'Status', 'All statuses', NOTIFICATION_STATUSES, STATUS_LABELS)}
        {textField(
          'recipient',
          'Recipient',
          { type: 'search', maxLength: 254, placeholder: 'Part of email or phone' },
          'w-60 max-w-full',
        )}
        {textField(
          'orderNumber',
          'Order number',
          { maxLength: 16, placeholder: 'ORD-261224-00001' },
          'w-48 max-w-full',
        )}
        {textField('from', 'From', { type: 'date' })}
        {textField('to', 'To', { type: 'date' })}
        <div className="flex gap-3 self-end">
          <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            Search
          </button>
          {filtered && (
            <button
              type="button"
              onClick={clearFilters}
              className={buttonClasses({ variant: 'ghost', size: 'sm' })}
            >
              Clear filters
            </button>
          )}
        </div>
      </form>

      {notice !== null && (
        <FormAlert tone={notice.tone} className="mb-4">
          {notice.text}
        </FormAlert>
      )}

      {logs.isPending ? (
        <Skeleton className="h-64" />
      ) : logs.isError ? (
        <ErrorState error={logs.error} onRetry={() => void logs.refetch()} />
      ) : (
        <>
          {open !== undefined ? (
            <LogDetail
              key={open.id}
              log={open}
              closeHref={closeHref}
              hrefFor={detailHref}
              onNotice={setNotice}
            />
          ) : (
            UUID.test(openId) && (
              <FormAlert tone="info" className="mb-4">
                That notification is not on this page of the log.{' '}
                <Link to={closeHref}>Hide this message</Link>
              </FormAlert>
            )
          )}
          {logs.data.items.length === 0 ? (
            <EmptyState
              title={filtered ? 'No notifications match these filters' : 'No notifications yet'}
            >
              {filtered ? 'Try other filters or clear them.' : null}
            </EmptyState>
          ) : (
            <>
              <p className="mb-2 text-sm text-ink-600" aria-live="polite">
                {countText(logs.data.meta?.totalItems ?? logs.data.items.length)}
              </p>
              <TableWrap label="Notifications">
                <thead>
                  <tr>
                    <th className={th}>Created</th>
                    <th className={th}>Event</th>
                    <th className={th}>Channel</th>
                    <th className={th}>Recipient</th>
                    <th className={th}>Status</th>
                    <th className={th}>Attempts</th>
                    <th className={th}>Related</th>
                    <th className={th}>
                      <span className="sr-only">Details</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {logs.data.items.map((l) => (
                    <tr key={l.id} aria-current={l.id === openId ? 'true' : undefined}>
                      <td className={td}>{formatDateTime(l.createdAt)}</td>
                      <td className={td}>
                        {eventLabel(l.event)}
                        {l.resendOfId !== null && (
                          <span className="block text-[13px] text-ink-600">Resend</span>
                        )}
                      </td>
                      <td className={td}>{channelLabel(l.channel)}</td>
                      <td className={cn(td, 'break-all')}>{l.recipient || '—'}</td>
                      <td className={td}>
                        <NotificationStatusBadge status={l.status} />
                        {l.lastError?.code != null && (
                          <span className="block text-[13px] text-ink-600">{l.lastError.code}</span>
                        )}
                      </td>
                      <td className={td}>{l.attemptCount}</td>
                      <td className={td}>
                        <LogLinks log={l} />
                      </td>
                      <td className={td}>
                        <Link
                          to={detailHref(l.id)}
                          aria-label={`Details: ${eventLabel(l.event)}, ${formatDateTime(l.createdAt)}`}
                        >
                          Details
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
              <Pagination
                page={query.page}
                totalPages={logs.data.meta?.totalPages ?? 1}
                hrefFor={(n) => hrefWith(BASE, params, { page: String(n), log: '' })}
              />
            </>
          )}
        </>
      )}
    </>
  );
}
