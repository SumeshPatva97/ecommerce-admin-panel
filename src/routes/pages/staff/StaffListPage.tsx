import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';

import { PageHeader, PageTabs, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { buttonClasses } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  fullName,
  LargerScreenNotice,
  listRoles,
  listStaff,
  STAFF_STATUSES,
  STATUS_LABELS,
  StatusBadge,
  type StaffStatus,
} from '@/features/staff';
import { qk, STALE } from '@/lib/apiClient';
import { formatDateTime } from '@/lib/dates';
import { usePermission } from '@/lib/permissions';

const inputClass =
  'h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

/** Tabs of Staff, roles & permissions (ADMIN_SITEMAP.md A-31/A-32). */
export function StaffRolesTabs() {
  const canStaff = usePermission('admin_users.view');
  const canRoles = usePermission('roles.view');
  return (
    <PageTabs
      tabs={[
        { to: '/admin-users', label: 'Staff', show: canStaff },
        { to: '/roles', label: 'Roles', show: canRoles },
      ]}
    />
  );
}

/** `/admin-users` — staff accounts; search, filters and page live in the address. */
export function StaffListPage() {
  const [params, setParams] = useSearchParams();
  const canInvite = usePermission('admin_users.create');
  const canRoles = usePermission('roles.view');
  const page = Math.max(1, Number(params.get('page')) || 1);
  const q = params.get('q') ?? '';
  const statusParam = params.get('status');
  const status = STAFF_STATUSES.find((s) => s === statusParam);
  const roleId = params.get('roleId') ?? '';
  const [search, setSearch] = useState(q);

  const query = {
    page,
    ...(q !== '' ? { q } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(roleId !== '' ? { roleId } : {}),
  };
  const staff = useQuery({
    queryKey: qk.staff.list(query),
    queryFn: ({ signal }) => listStaff(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });
  const roles = useQuery({
    queryKey: qk.roles.list({ page: 1, limit: 100 }),
    queryFn: ({ signal }) => listRoles({ page: 1, limit: 100 }, signal),
    staleTime: STALE.list,
    enabled: canRoles,
  });

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === '') next.delete(key);
      else next.set(key, value);
    }
    next.delete('page');
    setParams(next);
  };
  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    update({ q: search.trim() });
  };
  const hrefFor = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('page');
    else next.set('page', String(n));
    const text = next.toString();
    return text === '' ? '/admin-users' : `/admin-users?${text}`;
  };
  const filtered = q !== '' || status !== undefined || roleId !== '';

  return (
    <>
      <PageHeader
        title="Staff, roles & permissions"
        actions={
          canInvite ? (
            <Link to="/admin-users/new" className={buttonClasses({ size: 'sm' })}>
              Invite staff
            </Link>
          ) : undefined
        }
      />
      <StaffRolesTabs />
      <LargerScreenNotice />
      <form
        role="search"
        onSubmit={submitSearch}
        className="mb-4 flex flex-wrap items-end gap-3"
        aria-label="Filter staff"
      >
        <label className="flex flex-col gap-1 text-sm">
          Search
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Name or email"
            className={inputClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Status
          <select
            value={status ?? ''}
            onChange={(event) => update({ status: event.target.value })}
            className={inputClass}
          >
            <option value="">All</option>
            {STAFF_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        {canRoles && (
          <label className="flex flex-col gap-1 text-sm">
            Role
            <select
              value={roleId}
              onChange={(event) => update({ roleId: event.target.value })}
              className={inputClass}
            >
              <option value="">All</option>
              {(roles.data?.items ?? []).map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          Search
        </button>
      </form>

      {staff.isPending ? (
        <Skeleton className="h-64" />
      ) : staff.isError ? (
        <ErrorState error={staff.error} onRetry={() => void staff.refetch()} />
      ) : staff.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No staff match these filters' : 'No staff yet'}>
          {filtered ? 'Try another search or clear the filters.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {staff.data.meta?.totalItems ?? staff.data.items.length} staff
          </p>
          <TableWrap label="Staff">
            <thead>
              <tr>
                <th className={th}>Name</th>
                <th className={th}>Roles</th>
                <th className={th}>Status</th>
                <th className={th}>Two-step</th>
                <th className={th}>Last sign-in</th>
              </tr>
            </thead>
            <tbody>
              {staff.data.items.map((person) => (
                <tr key={person.id}>
                  <td className={td}>
                    <Link to={`/admin-users/${person.id}`} className="font-semibold text-wine-800">
                      {fullName(person)}
                    </Link>
                    <div className="break-all text-ink-600">{person.email}</div>
                  </td>
                  <td className={td}>
                    {person.isSuperadmin
                      ? 'Superadmin'
                      : person.roles.map((role) => role.name).join(', ') || '—'}
                  </td>
                  <td className={td}>
                    <StatusBadge status={person.status as StaffStatus} />
                  </td>
                  <td className={td}>{person.mfaEnabled ? 'On' : 'Off'}</td>
                  <td className={td}>
                    {person.lastLoginAt !== null ? formatDateTime(person.lastLoginAt) : 'Never'}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination page={page} totalPages={staff.data.meta?.totalPages ?? 1} hrefFor={hrefFor} />
        </>
      )}
    </>
  );
}
