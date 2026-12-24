import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Fragment, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';

import { PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  AUDIT_ACTIONS,
  AUDIT_FILTER_KEYS,
  exportAuditCsv,
  listAuditLogs,
  type AuditEntry,
  type AuditFilters,
} from '@/features/audit';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { LargerScreenNotice } from '@/features/staff';
import { qk, STALE } from '@/lib/apiClient';
import { formatDateTime } from '@/lib/dates';
import { saveBlob } from '@/lib/download';
import { toProblem, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

const inputClass =
  'h-11 w-full rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

const words = (code: string) => code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ');

function readFilters(params: URLSearchParams): AuditFilters {
  const filters: AuditFilters = {};
  for (const key of AUDIT_FILTER_KEYS) {
    const value = params.get(key)?.trim();
    if (value === undefined || value === '') continue;
    if (key === 'outcome') {
      if (value === 'SUCCESS' || value === 'FAILURE') filters.outcome = value;
    } else filters[key] = value;
  }
  return filters;
}

/**
 * `/audit-logs` — read-only for everyone (ROLE_PERMISSION_AND_AUDIT_LOGS.md §12). Filters live in
 * the address; an entry opens in place, as the API has no endpoint for a single entry.
 */
export function AuditLogsPage() {
  const [params, setParams] = useSearchParams();
  const canExport = usePermission('audit_logs.export');
  const withReauth = useReauth();
  const filters = readFilters(params);
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [draft, setDraft] = useState<AuditFilters>(filters);
  const [open, setOpen] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);

  const query = { ...filters, page };
  const logs = useQuery({
    queryKey: qk.auditLogs(query),
    queryFn: ({ signal }) => listAuditLogs(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  const apply = (event: FormEvent) => {
    event.preventDefault();
    const next = new URLSearchParams();
    for (const key of AUDIT_FILTER_KEYS) {
      const value = draft[key]?.trim();
      if (value !== undefined && value !== '') next.set(key, value);
    }
    setOpen(null);
    setParams(next);
  };
  const clear = () => {
    setDraft({});
    setOpen(null);
    setParams(new URLSearchParams());
  };
  const hrefFor = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('page');
    else next.set('page', String(n));
    const text = next.toString();
    return text === '' ? '/audit-logs' : `/audit-logs?${text}`;
  };
  const exportCsv = async () => {
    setExporting(true);
    setProblem(null);
    try {
      const blob = await withReauth(() => exportAuditCsv(filters));
      saveBlob(blob, `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) setProblem(toProblem(error));
    } finally {
      setExporting(false);
    }
  };
  const field = (key: keyof AuditFilters) => ({
    value: draft[key] ?? '',
    onChange: (event: { target: { value: string } }) =>
      setDraft((d) => ({ ...d, [key]: event.target.value })),
  });
  const filtered = Object.keys(filters).length > 0;

  return (
    <>
      <PageHeader
        title="Audit logs"
        actions={
          canExport ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={exporting}
              onClick={() => void exportCsv()}
            >
              {exporting ? 'Exporting…' : 'Export CSV'}
            </Button>
          ) : undefined
        }
      />
      <LargerScreenNotice />
      <FormAlert problem={problem} className="mb-4" />
      <form
        onSubmit={apply}
        aria-label="Filter audit logs"
        className="mb-6 grid gap-3 border border-line-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <label className="flex flex-col gap-1 text-sm">
          From
          <input type="date" className={inputClass} {...field('from')} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          To
          <input type="date" className={inputClass} {...field('to')} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Staff email
          <input type="email" className={inputClass} {...field('actorEmail')} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Action
          <select className={inputClass} {...field('action')}>
            <option value="">All</option>
            {AUDIT_ACTIONS.map((action) => (
              <option key={action} value={action}>
                {words(action)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Module
          <input className={inputClass} placeholder="e.g. admin_users" {...field('module')} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Record type
          <input className={inputClass} placeholder="e.g. User" {...field('entityType')} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Record id
          <input className={inputClass} {...field('entityId')} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Outcome
          <select className={inputClass} {...field('outcome')}>
            <option value="">All</option>
            <option value="SUCCESS">Success</option>
            <option value="FAILURE">Failure</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-3 sm:col-span-2 lg:col-span-4">
          <button type="submit" className={buttonClasses({ size: 'sm' })}>
            Apply filters
          </button>
          {filtered && (
            <Button variant="ghost" size="sm" onClick={clear}>
              Clear
            </Button>
          )}
        </div>
      </form>

      {logs.isPending ? (
        <Skeleton className="h-64" />
      ) : logs.isError ? (
        <ErrorState error={logs.error} onRetry={() => void logs.refetch()} />
      ) : logs.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No entries match these filters' : 'No entries yet'} />
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {logs.data.meta?.totalItems ?? logs.data.items.length} entries · times in India time
          </p>
          <TableWrap label="Audit log entries">
            <thead>
              <tr>
                <th className={th}>When</th>
                <th className={th}>Who</th>
                <th className={th}>Action</th>
                <th className={th}>Record</th>
                <th className={th}>Outcome</th>
                <th className={th}>
                  <span className="sr-only">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {logs.data.items.map((entry) => (
                <Fragment key={entry.id}>
                  <tr>
                    <td className={`${td} whitespace-nowrap`}>{formatDateTime(entry.createdAt)}</td>
                    <td className={td}>{actorText(entry)}</td>
                    <td className={td}>
                      {words(entry.action)}
                      {entry.eventKey !== null && (
                        <div className="text-xs text-ink-600">{entry.eventKey}</div>
                      )}
                    </td>
                    <td className={td}>
                      {entry.entityLabel ?? entry.entityType}
                      <div className="text-xs text-ink-600">{entry.module}</div>
                    </td>
                    <td className={td}>
                      <Badge tone={entry.outcome === 'SUCCESS' ? 'ok' : 'danger'}>
                        {entry.outcome === 'SUCCESS' ? 'Success' : 'Failure'}
                      </Badge>
                    </td>
                    <td className={td}>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-expanded={open === entry.id}
                        aria-controls={`audit-${entry.id}`}
                        onClick={() => setOpen((id) => (id === entry.id ? null : entry.id))}
                      >
                        {open === entry.id ? 'Hide' : 'Details'}
                      </Button>
                    </td>
                  </tr>
                  {open === entry.id && (
                    <tr id={`audit-${entry.id}`}>
                      <td colSpan={6} className={`${td} bg-ivory-50`}>
                        <EntryDetails entry={entry} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </TableWrap>
          <Pagination page={page} totalPages={logs.data.meta?.totalPages ?? 1} hrefFor={hrefFor} />
        </>
      )}
    </>
  );
}

function actorText(entry: AuditEntry): string {
  const { actor } = entry;
  if (actor.type === 'SYSTEM') return 'System';
  const who = actor.name ?? (actor.type === 'CUSTOMER' ? 'A customer' : 'Unknown');
  return actor.isSuperadmin ? `${who} (Superadmin)` : who;
}

const show = (value: unknown): string =>
  value === undefined || value === null
    ? '—'
    : typeof value === 'string'
      ? value
      : JSON.stringify(value);

function EntryDetails({ entry }: { entry: AuditEntry }) {
  const old = entry.changes?.old ?? null;
  const next = entry.changes?.new ?? null;
  const fields =
    entry.changedFields.length > 0
      ? entry.changedFields
      : [...new Set([...Object.keys(old ?? {}), ...Object.keys(next ?? {})])];
  return (
    <div className="space-y-4">
      {fields.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="mb-2 text-left font-semibold">Changes</caption>
            <thead>
              <tr>
                <th className="py-1 pr-4 font-medium text-ink-600">Field</th>
                <th className="py-1 pr-4 font-medium text-ink-600">Before</th>
                <th className="py-1 font-medium text-ink-600">After</th>
              </tr>
            </thead>
            <tbody>
              {fields.map((name) => (
                <tr key={name}>
                  <td className="py-1 pr-4 align-top">{name}</td>
                  <td className="break-all py-1 pr-4 align-top">{show(old?.[name])}</td>
                  <td className="break-all py-1 align-top">{show(next?.[name])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        {entry.reason !== null && (
          <>
            <dt className="text-ink-600">Reason</dt>
            <dd>{entry.reason}</dd>
          </>
        )}
        <dt className="text-ink-600">Record</dt>
        <dd className="break-all">
          {entry.entityType}
          {entry.entityId !== null && ` · ${entry.entityId}`}
        </dd>
        {entry.actor.roles.length > 0 && (
          <>
            <dt className="text-ink-600">Role</dt>
            <dd>{entry.actor.roles.join(', ')}</dd>
          </>
        )}
        <dt className="text-ink-600">IP address</dt>
        <dd>{entry.ip ?? '—'}</dd>
        <dt className="text-ink-600">Device</dt>
        <dd className="break-all">{entry.userAgent ?? '—'}</dd>
        <dt className="text-ink-600">Request id</dt>
        <dd className="break-all font-mono text-xs">{entry.requestId ?? '—'}</dd>
        {entry.metadata !== null && (
          <>
            <dt className="text-ink-600">More</dt>
            <dd className="break-all font-mono text-xs">{JSON.stringify(entry.metadata)}</dd>
          </>
        )}
      </dl>
    </div>
  );
}
