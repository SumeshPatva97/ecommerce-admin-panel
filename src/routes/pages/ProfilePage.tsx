import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { PasswordField } from '@/components/ui/Field';
import { PageTitle } from '@/components/ui/PageTitle';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  changePassword,
  changePasswordSchema,
  getMe,
  getSessions,
  revokeSession,
  type ChangePasswordValues,
} from '@/features/auth';
import { qk, STALE } from '@/lib/apiClient';
import { formatDateTime } from '@/lib/dates';
import { applyApiError, toProblem, type FormProblem } from '@/lib/forms';

/** `/profile` — own account, password and signed-in devices (R-13). Needs no permission. */
export function ProfilePage() {
  return (
    <>
      <PageTitle title="Your profile" />
      <h1 className="text-3xl">Your profile</h1>
      <div className="mt-6 grid max-w-5xl gap-6 lg:grid-cols-2">
        <AccountCard />
        <PasswordCard />
        <div className="lg:col-span-2">
          <SessionsCard />
        </div>
      </div>
    </>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="border border-line-200 bg-white p-5 md:p-6">
      <h2 className="mb-4 text-xl">{title}</h2>
      {children}
    </section>
  );
}

function AccountCard() {
  const me = useQuery({
    queryKey: qk.me(),
    queryFn: ({ signal }) => getMe(signal),
    staleTime: STALE.me,
  });
  return (
    <Card title="Account">
      {me.isPending ? (
        <Skeleton className="h-24" />
      ) : me.isError ? (
        <ErrorState error={me.error} onRetry={() => void me.refetch()} />
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-ink-600">Name</dt>
          <dd>{[me.data.user.firstName, me.data.user.lastName].filter(Boolean).join(' ')}</dd>
          <dt className="text-ink-600">Email</dt>
          <dd className="break-all">{me.data.user.email}</dd>
          <dt className="text-ink-600">Role</dt>
          <dd>
            {me.data.user.isSuperadmin
              ? 'Superadmin'
              : me.data.roles.map((role) => role.name).join(', ') || 'No role'}
          </dd>
          <dt className="text-ink-600">Two-step verification</dt>
          <dd>{me.data.user.mfaEnabled ? 'On' : 'Off'}</dd>
          <dt className="text-ink-600">Last sign-in</dt>
          <dd>{me.data.user.lastLoginAt ? formatDateTime(me.data.user.lastLoginAt) : '—'}</dd>
        </dl>
      )}
    </Card>
  );
}

function PasswordCard() {
  const queryClient = useQueryClient();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [done, setDone] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    mode: 'onTouched',
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });

  const submit = handleSubmit(async ({ currentPassword, newPassword }) => {
    setProblem(null);
    setDone(false);
    try {
      await changePassword(currentPassword, newPassword);
      reset();
      setDone(true);
      void queryClient.invalidateQueries({ queryKey: qk.sessions() });
    } catch (error) {
      setProblem(applyApiError(error, setError, ['currentPassword', 'newPassword']));
    }
  });

  return (
    <Card title="Change password">
      <form onSubmit={submit} noValidate className="space-y-4">
        {done && (
          <FormAlert tone="success">
            Your password is changed. Your other devices were signed out.
          </FormAlert>
        )}
        <FormAlert problem={problem} />
        <PasswordField
          label="Current password"
          autoComplete="current-password"
          required
          error={errors.currentPassword?.message}
          {...register('currentPassword')}
        />
        <PasswordField
          label="New password"
          autoComplete="new-password"
          required
          hint="At least 10 characters."
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <PasswordField
          label="Repeat the new password"
          autoComplete="new-password"
          required
          error={errors.confirm?.message}
          {...register('confirm')}
        />
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Change password'}
        </Button>
      </form>
    </Card>
  );
}

function SessionsCard() {
  const queryClient = useQueryClient();
  const sessions = useQuery({
    queryKey: qk.sessions(),
    queryFn: ({ signal }) => getSessions(signal),
  });
  const revoke = useMutation({
    mutationFn: revokeSession,
    onSettled: () => queryClient.invalidateQueries({ queryKey: qk.sessions() }),
  });

  return (
    <Card title="Signed-in devices">
      {revoke.isError && <FormAlert problem={toProblem(revoke.error)} className="mb-4" />}
      {sessions.isPending ? (
        <Skeleton className="h-24" />
      ) : sessions.isError ? (
        <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} />
      ) : (
        <ul className="divide-y divide-line-200">
          {sessions.data.map((session) => (
            <li
              key={session.sessionId}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="text-sm">
                <p className="font-semibold">
                  {session.deviceLabel}
                  {session.current && (
                    <span className="ml-2 font-normal text-success-800">(this device)</span>
                  )}
                </p>
                <p className="text-ink-600">
                  Last used {formatDateTime(session.lastUsedAt)}
                  {session.ipAddress !== null && ` · ${session.ipAddress}`}
                </p>
              </div>
              {!session.current && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(session.sessionId)}
                  aria-label={`Sign out ${session.deviceLabel}`}
                >
                  Sign out
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
