import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router';

import { Card, PageHeader } from '@/components/admin/Layout';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { CheckboxField, TextField } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import {
  inviteSchema,
  inviteStaff,
  LargerScreenNotice,
  listRoles,
  type InviteValues,
} from '@/features/staff';
import { qk, STALE } from '@/lib/apiClient';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';
import { useSessionStore } from '@/stores/sessionStore';

/**
 * `/admin-users/new` — invite a staff member (ADMIN_SITEMAP.md §6.6). The API creates the account
 * as invited and emails a link to `/accept-invite`. Roles can be given only with `roles.view`;
 * the Superadmin box is shown to Superadmins only (R11).
 */
export function InviteStaffPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const canRoles = usePermission('roles.view');
  const isSuperadmin = useSessionStore((state) => state.user?.isSuperadmin === true);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const roles = useQuery({
    queryKey: qk.roles.list({ page: 1, limit: 100, isActive: 'true' }),
    queryFn: ({ signal }) => listRoles({ page: 1, limit: 100, isActive: 'true' }, signal),
    staleTime: STALE.list,
    enabled: canRoles,
  });
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<InviteValues>({
    resolver: zodResolver(inviteSchema),
    mode: 'onTouched',
    defaultValues: {
      email: '',
      firstName: '',
      lastName: '',
      phone: '',
      roleIds: [],
      isSuperadmin: false,
    },
  });
  const makeSuperadmin = useWatch({ control, name: 'isSuperadmin' });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const created = await withReauth(() =>
        inviteStaff({
          email: values.email,
          firstName: values.firstName,
          ...(values.lastName !== '' ? { lastName: values.lastName } : {}),
          ...(values.phone !== '' ? { phone: values.phone } : {}),
          roleIds: values.isSuperadmin ? [] : values.roleIds,
          ...(isSuperadmin && values.isSuperadmin ? { isSuperadmin: true } : {}),
        }),
      );
      void queryClient.invalidateQueries({ queryKey: qk.staff.all() });
      void navigate(`/admin-users/${created.id}`, { state: { invited: created.email } });
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(
        applyApiError(error, setError, ['email', 'firstName', 'lastName', 'phone', 'roleIds']),
      );
    }
  });

  // The Superadmin role is never assigned as a role; Admin only by a Superadmin (OQ-28).
  const assignable = (roles.data?.items ?? []).filter(
    (role) => role.code !== 'SUPERADMIN' && (role.code !== 'ADMIN' || isSuperadmin),
  );

  return (
    <>
      <PageHeader title="Invite staff" back={{ to: '/admin-users', label: 'Staff' }} />
      <LargerScreenNotice />
      <form onSubmit={submit} noValidate className="grid max-w-4xl gap-6 lg:grid-cols-2">
        <Card title="Details">
          <div className="space-y-4">
            <FormAlert problem={problem} />
            <TextField
              label="Email address"
              type="email"
              autoComplete="off"
              required
              error={errors.email?.message}
              {...register('email')}
            />
            <TextField
              label="First name"
              required
              error={errors.firstName?.message}
              {...register('firstName')}
            />
            <TextField
              label="Last name"
              error={errors.lastName?.message}
              {...register('lastName')}
            />
            <TextField
              label="Mobile number"
              type="tel"
              hint="Indian mobile number, e.g. +91 98765 43210."
              error={errors.phone?.message}
              {...register('phone')}
            />
          </div>
        </Card>
        <Card title="Access">
          <div className="space-y-3">
            {isSuperadmin && (
              <CheckboxField
                label="Make this person a Superadmin (every permission; at most a few accounts)"
                {...register('isSuperadmin')}
              />
            )}
            {makeSuperadmin ? (
              <p className="text-sm text-ink-600">A Superadmin needs no roles.</p>
            ) : !canRoles ? (
              <p className="text-sm text-ink-600">
                You cannot see roles, so the account is invited without a role. Someone with access
                to roles can add them later.
              </p>
            ) : roles.isPending ? (
              <Skeleton className="h-24" />
            ) : (
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Roles</legend>
                <p className="mb-3 text-sm text-ink-600">
                  You can only give roles whose permissions you hold yourself.
                </p>
                <div className="space-y-2">
                  {assignable.map((role) => (
                    <CheckboxField
                      key={role.id}
                      label={role.name}
                      value={role.id}
                      {...register('roleIds')}
                    />
                  ))}
                </div>
                {errors.roleIds?.message !== undefined && (
                  <p className="mt-1.5 text-[13px] text-danger-600">{errors.roleIds.message}</p>
                )}
              </fieldset>
            )}
          </div>
        </Card>
        <div className="lg:col-span-2">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Sending…' : 'Send invitation'}
          </Button>
        </div>
      </form>
    </>
  );
}
