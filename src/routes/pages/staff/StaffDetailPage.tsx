import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useLocation, useNavigate, useParams } from 'react-router';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Card, PageHeader } from '@/components/admin/Layout';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CheckboxField, TextField } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import {
  deleteStaff,
  fullName,
  getPermissionCatalogue,
  getStaff,
  LargerScreenNotice,
  listRoles,
  profileSchema,
  revokeStaffSessions,
  setDenyOverrides,
  setStaffRoles,
  setStaffStatus,
  StatusBadge,
  updateStaff,
  type ProfileValues,
  type StaffDetail,
} from '@/features/staff';
import { isNotFound, qk, STALE } from '@/lib/apiClient';
import { formatDateTime } from '@/lib/dates';
import { applyApiError, toProblem, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';
import { useSessionStore } from '@/stores/sessionStore';

import { NotFoundPage } from '../ErrorPages';

type Notice = { tone: 'success' | 'error'; text: string } | null;

const signedOutText = (n: number) =>
  n > 0 ? ` They were signed out on ${n === 1 ? 'one device' : `${n} devices`}.` : '';

/** `/admin-users/:userId` — profile, roles, permissions and access of one staff member. */
export function StaffDetailPage() {
  const { userId = '' } = useParams();
  const location = useLocation();
  const invited = (location.state as { invited?: string } | null)?.invited;
  const myId = useSessionStore((state) => state.user?.id);
  const staff = useQuery({
    queryKey: qk.staff.detail(userId),
    queryFn: ({ signal }) => getStaff(userId, signal),
  });

  if (staff.isPending) return <Skeleton className="h-96" />;
  if (staff.isError) {
    if (isNotFound(staff.error)) return <NotFoundPage />;
    return <ErrorState error={staff.error} onRetry={() => void staff.refetch()} />;
  }
  const person = staff.data;
  const self = person.id === myId;

  return (
    <>
      <PageHeader
        title={fullName(person)}
        back={{ to: '/admin-users', label: 'Staff' }}
        status={
          <>
            <StatusBadge status={person.status} />
            {person.isSuperadmin && <Badge tone="info">Superadmin</Badge>}
          </>
        }
      />
      <LargerScreenNotice />
      {invited !== undefined && (
        <FormAlert tone="success" className="mb-6">
          Invitation sent to {invited}. The link is valid for 72 hours.
        </FormAlert>
      )}
      {self && (
        <FormAlert tone="info" className="mb-6">
          This is your own account. Nobody can change their own access or status; use your profile
          for your password and devices.
        </FormAlert>
      )}
      <div className="grid max-w-6xl gap-6 lg:grid-cols-2">
        <ProfileCard person={person} />
        <RolesCard person={person} self={self} />
        <PermissionsCard person={person} self={self} />
        <AccessCard person={person} self={self} />
      </div>
    </>
  );
}

function useRefresh(userId: string) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: qk.staff.all() });
    void queryClient.invalidateQueries({ queryKey: qk.staff.detail(userId) });
  };
}

function ProfileCard({ person }: { person: StaffDetail }) {
  const canUpdate = usePermission('admin_users.update');
  const withReauth = useReauth();
  const refresh = useRefresh(person.id);
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      firstName: person.firstName,
      lastName: person.lastName ?? '',
      phone: person.phone ?? '',
    },
  });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      await withReauth(() =>
        updateStaff(person.id, {
          firstName: values.firstName,
          lastName: values.lastName === '' ? null : values.lastName,
          phone: values.phone === '' ? null : values.phone,
        }),
      );
      refresh();
      setEditing(false);
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, ['firstName', 'lastName', 'phone']));
    }
  });

  return (
    <Card
      title="Profile"
      actions={
        canUpdate && !editing ? (
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            Edit
          </Button>
        ) : undefined
      }
    >
      {editing ? (
        <form onSubmit={submit} noValidate className="space-y-4">
          <FormAlert problem={problem} />
          <TextField
            label="First name"
            required
            error={errors.firstName?.message}
            {...register('firstName')}
          />
          <TextField label="Last name" error={errors.lastName?.message} {...register('lastName')} />
          <TextField
            label="Mobile number"
            type="tel"
            error={errors.phone?.message}
            {...register('phone')}
          />
          <div className="flex gap-3">
            <Button type="submit" size="sm" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : 'Save'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                reset();
                setProblem(null);
                setEditing(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-ink-600">Email</dt>
          <dd className="break-all">{person.email}</dd>
          <dt className="text-ink-600">Mobile</dt>
          <dd>{person.phone ?? '—'}</dd>
          <dt className="text-ink-600">Two-step verification</dt>
          <dd>{person.mfaEnabled ? 'On' : 'Off'}</dd>
          <dt className="text-ink-600">Last sign-in</dt>
          <dd>{person.lastLoginAt !== null ? formatDateTime(person.lastLoginAt) : 'Never'}</dd>
          <dt className="text-ink-600">Added</dt>
          <dd>{formatDateTime(person.createdAt)}</dd>
        </dl>
      )}
    </Card>
  );
}

function RolesCard({ person, self }: { person: StaffDetail; self: boolean }) {
  const canUpdate = usePermission('admin_users.update');
  const canRoles = usePermission('roles.view');
  const isSuperadmin = useSessionStore((state) => state.user?.isSuperadmin === true);
  const withReauth = useReauth();
  const refresh = useRefresh(person.id);
  const current = person.roles.map((role) => role.id);
  const [selected, setSelected] = useState<string[]>(current);
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);
  const editable = canUpdate && canRoles && !self && !person.isSuperadmin;
  const roles = useQuery({
    queryKey: qk.roles.list({ page: 1, limit: 100 }),
    queryFn: ({ signal }) => listRoles({ page: 1, limit: 100 }, signal),
    staleTime: STALE.list,
    enabled: editable,
  });

  if (person.isSuperadmin) {
    return (
      <Card title="Roles">
        <p className="text-sm text-ink-600">
          A Superadmin has every permission; roles do not apply.
        </p>
      </Card>
    );
  }

  const changed =
    selected.length !== current.length || selected.some((id) => !current.includes(id));
  const save = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const result = await withReauth(() => setStaffRoles(person.id, selected));
      refresh();
      setNotice({ tone: 'success', text: `Roles saved.${signedOutText(result.sessionsRevoked)}` });
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) {
        setNotice({ tone: 'error', text: toProblem(error).message });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Roles">
      {notice !== null && (
        <FormAlert tone={notice.tone} className="mb-4">
          {notice.text}
        </FormAlert>
      )}
      {!editable ? (
        <p className="text-sm">{person.roles.map((role) => role.name).join(', ') || 'No role'}</p>
      ) : roles.isPending ? (
        <Skeleton className="h-24" />
      ) : roles.isError ? (
        <ErrorState error={roles.error} onRetry={() => void roles.refetch()} />
      ) : (
        <fieldset>
          <legend className="sr-only">Roles of {fullName(person)}</legend>
          <div className="space-y-2">
            {roles.data.items
              .filter((role) => role.code !== 'SUPERADMIN')
              .map((role) => (
                <CheckboxField
                  key={role.id}
                  label={`${role.name}${role.isActive ? '' : ' (inactive)'}`}
                  checked={selected.includes(role.id)}
                  disabled={role.code === 'ADMIN' && !isSuperadmin}
                  onChange={(event) =>
                    setSelected((ids) =>
                      event.target.checked ? [...ids, role.id] : ids.filter((id) => id !== role.id),
                    )
                  }
                />
              ))}
          </div>
          <p className="mt-3 text-sm text-ink-600">
            Changing roles signs this person out everywhere, so the new access applies at once.
          </p>
          <Button
            className="mt-4"
            size="sm"
            disabled={!changed || saving}
            onClick={() => void save()}
          >
            {saving ? 'Saving…' : 'Save roles'}
          </Button>
        </fieldset>
      )}
    </Card>
  );
}

function PermissionsCard({ person, self }: { person: StaffDetail; self: boolean }) {
  const canUpdate = usePermission('admin_users.update');
  const withReauth = useReauth();
  const refresh = useRefresh(person.id);
  const [adding, setAdding] = useState('');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);
  // Readable names come from the catalogue, which needs roles.view; otherwise keys are shown.
  const canRoles = usePermission('roles.view');
  const catalogue = useQuery({
    queryKey: qk.permissionCatalogue(),
    queryFn: ({ signal }) => getPermissionCatalogue(signal),
    staleTime: Infinity,
    enabled: canRoles,
  });
  const labelOf = (key: string): string => {
    for (const group of catalogue.data ?? []) {
      const action = group.actions.find((a) => a.key === key);
      if (action !== undefined) return `${group.label} · ${action.label}`;
    }
    return key;
  };

  if (person.permissions === 'ALL') {
    return (
      <Card title="Permissions">
        <p className="text-sm text-ink-600">Every permission (Superadmin).</p>
      </Card>
    );
  }
  const effective = person.permissions;
  const denied = person.deniedOverrides;
  const editable = canUpdate && !self;
  const candidates = effective.filter((key) => !denied.some((d) => d.permissionKey === key));

  const saveOverrides = async (
    next: { permissionKey: string; reason?: string }[],
    done: string,
  ) => {
    setSaving(true);
    setNotice(null);
    try {
      const result = await withReauth(() => setDenyOverrides(person.id, next));
      refresh();
      setAdding('');
      setReason('');
      setNotice({ tone: 'success', text: `${done}${signedOutText(result.sessionsRevoked)}` });
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) {
        setNotice({ tone: 'error', text: toProblem(error).message });
      }
    } finally {
      setSaving(false);
    }
  };
  const keep = denied.map((d) => ({
    permissionKey: d.permissionKey,
    ...(d.reason !== null ? { reason: d.reason } : {}),
  }));

  return (
    <Card title="Permissions">
      {notice !== null && (
        <FormAlert tone={notice.tone} className="mb-4">
          {notice.text}
        </FormAlert>
      )}
      <details className="mb-4 text-sm">
        <summary className="cursor-pointer">
          {effective.length} {effective.length === 1 ? 'permission' : 'permissions'} from roles
        </summary>
        <ul className="mt-2 columns-1 gap-6 sm:columns-2">
          {effective.map((key) => (
            <li key={key} className="py-0.5">
              {labelOf(key)}
            </li>
          ))}
        </ul>
      </details>

      <h3 className="mb-2 text-base font-semibold">Blocked for this person</h3>
      {denied.length === 0 ? (
        <p className="text-sm text-ink-600">Nothing is blocked.</p>
      ) : (
        <ul className="divide-y divide-line-200 text-sm">
          {denied.map((d) => (
            <li
              key={d.permissionKey}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <span>
                {labelOf(d.permissionKey)}
                {d.reason !== null && <span className="block text-ink-600">{d.reason}</span>}
              </span>
              {editable && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={saving}
                  aria-label={`Unblock ${labelOf(d.permissionKey)}`}
                  onClick={() =>
                    void saveOverrides(
                      keep.filter((k) => k.permissionKey !== d.permissionKey),
                      'Permission unblocked.',
                    )
                  }
                >
                  Unblock
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && candidates.length > 0 && (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
            Block a permission
            <select
              value={adding}
              onChange={(event) => setAdding(event.target.value)}
              className="h-11 rounded-sm border border-line-400 bg-white px-3"
            >
              <option value="">Choose…</option>
              {candidates.map((key) => (
                <option key={key} value={key}>
                  {labelOf(key)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
            Reason (optional)
            <input
              value={reason}
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
              className="h-11 rounded-sm border border-line-400 bg-white px-3"
            />
          </label>
          <Button
            size="sm"
            disabled={adding === '' || saving}
            onClick={() =>
              void saveOverrides(
                [
                  ...keep,
                  {
                    permissionKey: adding,
                    ...(reason.trim() !== '' ? { reason: reason.trim() } : {}),
                  },
                ],
                'Permission blocked.',
              )
            }
          >
            Block
          </Button>
        </div>
      )}
    </Card>
  );
}

type Pending =
  | { kind: 'status'; status: 'ACTIVE' | 'SUSPENDED' | 'DISABLED' }
  | { kind: 'sessions' }
  | { kind: 'delete' }
  | null;

function AccessCard({ person, self }: { person: StaffDetail; self: boolean }) {
  const canUpdate = usePermission('admin_users.update');
  const canDelete = usePermission('admin_users.delete');
  const withReauth = useReauth();
  const refresh = useRefresh(person.id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<Pending>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const name = fullName(person);

  if (self) {
    return (
      <Card title="Access">
        <p className="text-sm text-ink-600">You cannot change your own access.</p>
      </Card>
    );
  }
  if (!canUpdate && !canDelete) {
    return (
      <Card title="Access">
        <p className="text-sm text-ink-600">You can see this account but not change its access.</p>
      </Card>
    );
  }

  const statusActions: { status: 'ACTIVE' | 'SUSPENDED' | 'DISABLED'; label: string }[] =
    person.status === 'ACTIVE'
      ? [
          { status: 'SUSPENDED', label: 'Suspend' },
          { status: 'DISABLED', label: 'Disable' },
        ]
      : person.status === 'SUSPENDED'
        ? [
            { status: 'ACTIVE', label: 'Reactivate' },
            { status: 'DISABLED', label: 'Disable' },
          ]
        : person.status === 'DISABLED'
          ? [{ status: 'ACTIVE', label: 'Reactivate' }]
          : [{ status: 'DISABLED', label: 'Cancel invitation (disable)' }];

  const dialog = (() => {
    if (pending === null) return null;
    const close = () => setPending(null);
    if (pending.kind === 'status') {
      const verb = { ACTIVE: 'Reactivate', SUSPENDED: 'Suspend', DISABLED: 'Disable' }[
        pending.status
      ];
      return (
        <ConfirmDialog
          title={`${verb} ${name}?`}
          consequences={
            pending.status === 'ACTIVE'
              ? ['They can sign in again with their password and two-step code.']
              : [
                  'They are signed out on every device at once.',
                  pending.status === 'SUSPENDED'
                    ? 'They cannot sign in until the account is reactivated.'
                    : 'The account is closed; it can be reactivated later if needed.',
                ]
          }
          confirmLabel={verb}
          withReason
          danger={pending.status !== 'ACTIVE'}
          onClose={close}
          onConfirm={async (reason) => {
            const result = await withReauth(() =>
              setStaffStatus(person.id, pending.status, reason),
            );
            refresh();
            setNotice(`Status changed.${signedOutText(result.sessionsRevoked)}`);
          }}
        />
      );
    }
    if (pending.kind === 'sessions') {
      return (
        <ConfirmDialog
          title={`Sign ${name} out everywhere?`}
          consequences={['Every device they are signed in on must sign in again.']}
          confirmLabel="Sign out everywhere"
          onClose={close}
          onConfirm={async () => {
            const result = await withReauth(() => revokeStaffSessions(person.id));
            setNotice(
              result.sessionsRevoked > 0
                ? `Signed out.${signedOutText(result.sessionsRevoked)}`
                : 'They were not signed in anywhere.',
            );
          }}
        />
      );
    }
    return (
      <ConfirmDialog
        title={`Delete ${name}?`}
        consequences={[
          'The account is removed from the staff list and signed out everywhere.',
          'Their past actions stay in the audit log.',
        ]}
        confirmLabel="Delete account"
        danger
        onClose={close}
        onConfirm={async () => {
          await withReauth(() => deleteStaff(person.id));
          void queryClient.invalidateQueries({ queryKey: qk.staff.all() });
          void navigate('/admin-users', { replace: true });
        }}
      />
    );
  })();

  return (
    <Card title="Access">
      {notice !== null && (
        <FormAlert tone="success" className="mb-4">
          {notice}
        </FormAlert>
      )}
      <div className="flex flex-wrap gap-3">
        {canUpdate &&
          statusActions.map((action) => (
            <Button
              key={action.status}
              variant={action.status === 'ACTIVE' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setPending({ kind: 'status', status: action.status })}
            >
              {action.label}
            </Button>
          ))}
        {canUpdate && (
          <Button variant="secondary" size="sm" onClick={() => setPending({ kind: 'sessions' })}>
            Sign out everywhere
          </Button>
        )}
        {canDelete && (
          <Button variant="danger" size="sm" onClick={() => setPending({ kind: 'delete' })}>
            Delete
          </Button>
        )}
      </div>
      <p className="mt-3 text-sm text-ink-600">
        Each of these asks for your password again and is kept in the audit log.
      </p>
      {dialog}
    </Card>
  );
}
