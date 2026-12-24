import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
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
  createRole,
  deleteRole,
  getPermissionCatalogue,
  getRole,
  LargerScreenNotice,
  listRoles,
  ROLE_CODE,
  roleSchema,
  setRolePermissions,
  updateRole,
  type PermissionGroup,
  type Role,
  type RoleValues,
} from '@/features/staff';
import { isNotFound, qk, STALE } from '@/lib/apiClient';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { can, usePermission } from '@/lib/permissions';
import { useSessionStore } from '@/stores/sessionStore';

import { NotFoundPage } from '../ErrorPages';
import { StaffRolesTabs } from './StaffListPage';

/** `/roles` — the Roles tab of Staff, roles & permissions. */
export function RolesListPage() {
  const [params] = useSearchParams();
  const canCreate = usePermission('roles.create');
  const page = Math.max(1, Number(params.get('page')) || 1);
  const roles = useQuery({
    queryKey: qk.roles.list({ page }),
    queryFn: ({ signal }) => listRoles({ page }, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Staff, roles & permissions"
        actions={
          canCreate ? (
            <Link to="/roles/new" className={buttonClasses({ size: 'sm' })}>
              New role
            </Link>
          ) : undefined
        }
      />
      <StaffRolesTabs />
      <LargerScreenNotice />
      {roles.isPending ? (
        <Skeleton className="h-64" />
      ) : roles.isError ? (
        <ErrorState error={roles.error} onRetry={() => void roles.refetch()} />
      ) : roles.data.items.length === 0 ? (
        <EmptyState title="No roles yet" />
      ) : (
        <>
          <TableWrap label="Roles">
            <thead>
              <tr>
                <th className={th}>Role</th>
                <th className={th}>Permissions</th>
                <th className={th}>Staff</th>
                <th className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {roles.data.items.map((role) => (
                <tr key={role.id}>
                  <td className={td}>
                    <Link to={`/roles/${role.id}`} className="font-semibold text-wine-800">
                      {role.name}
                    </Link>
                    <div className="text-ink-600">
                      {role.code}
                      {role.isSystem && ' · system role'}
                    </div>
                    {role.description !== null && (
                      <div className="mt-1 text-ink-600">{role.description}</div>
                    )}
                  </td>
                  <td className={td}>
                    {role.code === 'SUPERADMIN' ? 'All' : role.permissionCount}
                  </td>
                  <td className={td}>{role.userCount}</td>
                  <td className={td}>
                    <Badge tone={role.isActive ? 'ok' : 'muted'}>
                      {role.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination
            page={page}
            totalPages={roles.data.meta?.totalPages ?? 1}
            hrefFor={(n) => (n === 1 ? '/roles' : `/roles?page=${n}`)}
          />
        </>
      )}
    </>
  );
}

/** `/roles/new` and `/roles/:roleId` — role details and the module × action matrix. */
export function RoleEditPage() {
  const { roleId } = useParams();
  const catalogue = useQuery({
    queryKey: qk.permissionCatalogue(),
    queryFn: ({ signal }) => getPermissionCatalogue(signal),
    staleTime: Infinity,
  });
  const role = useQuery({
    queryKey: qk.roles.detail(roleId ?? ''),
    queryFn: ({ signal }) => getRole(roleId ?? '', signal),
    enabled: roleId !== undefined,
  });

  if (catalogue.isPending || (roleId !== undefined && role.isPending)) {
    return <Skeleton className="h-96" />;
  }
  if (role.isError) {
    if (isNotFound(role.error)) return <NotFoundPage />;
    return <ErrorState error={role.error} onRetry={() => void role.refetch()} />;
  }
  if (catalogue.isError) {
    return <ErrorState error={catalogue.error} onRetry={() => void catalogue.refetch()} />;
  }
  // Remount on a different role so the form starts from its values.
  return <RoleForm key={roleId ?? 'new'} role={role.data ?? null} catalogue={catalogue.data} />;
}

const ACTION_ORDER = ['view', 'create', 'update', 'delete', 'export', 'approve'];

function RoleForm({ role, catalogue }: { role: Role | null; catalogue: PermissionGroup[] }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const user = useSessionStore((state) => state.user);
  const myPermissions = useSessionStore((state) => state.permissions);
  const isSuperadmin = user?.isSuperadmin === true;
  const canCreate = usePermission('roles.create');
  const canUpdate = usePermission('roles.update');
  const canDelete = usePermission('roles.delete');
  const creating = role === null;
  const [keys, setKeys] = useState<string[]>(role?.permissionKeys ?? []);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Why the role cannot be changed here, if it cannot (the API applies the same rules).
  const lock: string | null = creating
    ? canCreate
      ? null
      : 'You cannot create roles.'
    : role.code === 'SUPERADMIN'
      ? 'The Superadmin role always has every permission and cannot be changed.'
      : !canUpdate
        ? 'You can see this role but not change it.'
        : role.isSystem && !isSuperadmin
          ? 'Only a Superadmin can change a system role.'
          : !isSuperadmin && (user?.roleCodes ?? []).includes(role.code)
            ? 'You cannot change a role that you hold yourself.'
            : null;
  const readOnly = lock !== null;
  const roleCode = role?.code ?? '';

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<RoleValues>({
    resolver: zodResolver(
      roleSchema.refine((v) => !creating || ROLE_CODE.test(v.code), {
        path: ['code'],
        message: 'Use 2–30 capital letters or _ (for example STORE_MANAGER).',
      }),
    ),
    defaultValues: {
      code: role?.code ?? '',
      name: role?.name ?? '',
      description: role?.description ?? '',
      isActive: role?.isActive ?? true,
      comment: '',
    },
  });

  const original = role?.permissionKeys ?? [];
  const keysChanged = keys.length !== original.length || keys.some((k) => !original.includes(k));

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setSaved(null);
    try {
      if (creating) {
        const created = await withReauth(() =>
          createRole({
            code: values.code,
            name: values.name,
            ...(values.description !== '' ? { description: values.description } : {}),
            permissionKeys: keys,
          }),
        );
        void queryClient.invalidateQueries({ queryKey: qk.roles.all() });
        void navigate(`/roles/${created.id}`, { replace: true });
        return;
      }
      const notes: string[] = [];
      if (
        dirtyFields.name === true ||
        dirtyFields.description === true ||
        dirtyFields.isActive === true
      ) {
        await withReauth(() =>
          updateRole(role.id, {
            name: values.name,
            description: values.description === '' ? null : values.description,
            isActive: values.isActive,
          }),
        );
        notes.push('Details saved.');
      }
      if (keysChanged) {
        const result = await withReauth(() => setRolePermissions(role.id, keys, values.comment));
        notes.push(
          `Permissions saved (${result.diff.added.length} added, ${result.diff.removed.length} removed).` +
            (result.affectedUsers > 0
              ? ` ${result.affectedUsers} staff with this role were signed out so the change applies at once.`
              : ''),
        );
      }
      void queryClient.invalidateQueries({ queryKey: qk.roles.all() });
      setSaved(notes.length > 0 ? notes.join(' ') : 'Nothing to save.');
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(
        // A refused permission (not held, reserved) has no field here: it shows above the form.
        applyApiError(error, setError, ['code', 'name', 'description', 'comment']),
      );
    }
  });

  const toggle = (key: string, on: boolean) =>
    setKeys((current) => (on ? [...current, key] : current.filter((k) => k !== key)));
  const held = (key: string) => can(myPermissions, isSuperadmin, key);
  const title = creating ? 'New role' : role.name;

  return (
    <>
      <PageHeader
        title={title}
        back={{ to: '/roles', label: 'Roles' }}
        status={
          role !== null ? (
            <>
              {role.isSystem && <Badge tone="info">System role</Badge>}
              <Badge tone={role.isActive ? 'ok' : 'muted'}>
                {role.isActive ? 'Active' : 'Inactive'}
              </Badge>
            </>
          ) : undefined
        }
        actions={
          !creating && canDelete && !role.isSystem && !readOnly ? (
            <Button variant="danger" size="sm" onClick={() => setConfirmDelete(true)}>
              Delete role
            </Button>
          ) : undefined
        }
      />
      <LargerScreenNotice />
      {lock !== null && (
        <FormAlert tone="info" className="mb-6">
          {lock}
        </FormAlert>
      )}
      <form onSubmit={submit} noValidate className="space-y-6">
        <FormAlert problem={problem} />
        {saved !== null && <FormAlert tone="success">{saved}</FormAlert>}
        <Card title="Details" className="max-w-2xl">
          <fieldset disabled={readOnly} className="space-y-4">
            {creating ? (
              <TextField
                label="Code"
                required
                hint="Capital letters and _ only; it cannot be changed later."
                error={errors.code?.message}
                {...register('code', { setValueAs: (v: string) => v.trim().toUpperCase() })}
              />
            ) : (
              <p className="text-sm">
                <span className="text-ink-600">Code:</span> {roleCode}
                {role.userCount > 0 && (
                  <span className="text-ink-600"> · held by {role.userCount} staff</span>
                )}
              </p>
            )}
            <TextField label="Name" required error={errors.name?.message} {...register('name')} />
            <TextField
              label="Description"
              error={errors.description?.message}
              {...register('description')}
            />
            {!creating && (
              <CheckboxField
                label="Active (staff with this role get its permissions)"
                {...register('isActive')}
              />
            )}
          </fieldset>
        </Card>

        <Card title="Permissions">
          <p className="mb-3 text-sm text-ink-600">
            <span aria-hidden="true">●</span> marks a critical permission: using it asks for the
            password again. You can only give permissions that you hold yourself.
          </p>
          <PermissionMatrix
            catalogue={catalogue}
            keys={keys}
            disabled={(action) =>
              readOnly ||
              (!held(action.key) && !keys.includes(action.key)) ||
              (action.isReserved && roleCode !== 'ADMIN')
            }
            onToggle={toggle}
          />
          {!creating && !readOnly && (
            <TextField
              className="mt-4 max-w-2xl"
              label="Note for the audit log"
              hint="Why the permissions change (kept with the change)."
              error={errors.comment?.message}
              {...register('comment')}
            />
          )}
        </Card>
        {!readOnly && (
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : creating ? 'Create role' : 'Save changes'}
          </Button>
        )}
      </form>
      {confirmDelete && role !== null && (
        <ConfirmDialog
          title={`Delete the role ${role.name}?`}
          consequences={[
            role.userCount > 0
              ? `${role.userCount} staff hold this role; they lose its permissions and are signed out.`
              : 'No staff hold this role.',
            'The change is kept in the audit log.',
          ]}
          confirmLabel="Delete role"
          danger
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await withReauth(() => deleteRole(role.id));
            void queryClient.invalidateQueries({ queryKey: qk.roles.all() });
            void navigate('/roles', { replace: true });
          }}
        />
      )}
    </>
  );
}

type Action = PermissionGroup['actions'][number];

function PermissionMatrix({
  catalogue,
  keys,
  disabled,
  onToggle,
}: {
  catalogue: PermissionGroup[];
  keys: string[];
  disabled: (action: Action) => boolean;
  onToggle: (key: string, on: boolean) => void;
}) {
  const columns = ACTION_ORDER.filter((name) =>
    catalogue.some((group) => group.actions.some((a) => a.action === name)),
  );
  const labelFor = (name: string) =>
    catalogue.flatMap((g) => g.actions).find((a) => a.action === name)?.label ?? name;
  return (
    <TableWrap label="Permission matrix">
      <thead>
        <tr>
          <th className={th} scope="col">
            Module
          </th>
          {columns.map((name) => (
            <th key={name} className={`${th} text-center`} scope="col">
              {labelFor(name)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {catalogue.map((group) => (
          <tr key={group.module}>
            <th scope="row" className={`${td} font-normal`}>
              {group.label}
            </th>
            {columns.map((name) => {
              const action = group.actions.find((a) => a.action === name);
              if (action === undefined) return <td key={name} className={td} />;
              return (
                <td key={name} className={`${td} text-center`}>
                  <label
                    className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1"
                    title={action.description}
                  >
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-wine-700"
                      checked={keys.includes(action.key)}
                      disabled={disabled(action)}
                      aria-label={`${group.label}: ${action.label}${action.isCritical ? ' (critical)' : ''}`}
                      onChange={(event) => onToggle(action.key, event.target.checked)}
                    />
                    {action.isCritical && (
                      <span aria-hidden="true" className="text-xs text-wine-700">
                        ●
                      </span>
                    )}
                  </label>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}
