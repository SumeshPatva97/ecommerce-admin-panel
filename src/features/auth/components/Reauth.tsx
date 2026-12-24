import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';

import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { PasswordField, TextField } from '@/components/ui/Field';
import { isApiError, qk } from '@/lib/apiClient';
import { applyApiError, type FormProblem } from '@/lib/forms';

import { reauthenticate } from '../api/authApi';
import { ReauthCancelled, ReauthContext, type WithReauth } from '../reauthContext';
import { reauthSchema, type ReauthValues } from '../types';

type Pending = { resolve: () => void; reject: (reason: unknown) => void };

/** Wraps the app; shows the password dialog when an operation needs it (see `useReauth`). */
export function ReauthProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);

  const withReauth = useCallback<WithReauth>(async (operation) => {
    try {
      return await operation();
    } catch (error) {
      if (!isApiError(error) || error.code !== 'REAUTH_REQUIRED') throw error;
      await new Promise<void>((resolve, reject) => setPending({ resolve, reject }));
      return operation();
    }
  }, []);

  return (
    <ReauthContext.Provider value={withReauth}>
      {children}
      {pending !== null && (
        <ReauthDialog
          onDone={() => {
            pending.resolve();
            setPending(null);
          }}
          onCancel={() => {
            pending.reject(new ReauthCancelled());
            setPending(null);
          }}
        />
      )}
    </ReauthContext.Provider>
  );
}

function ReauthDialog({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const queryClient = useQueryClient();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ReauthValues>({
    resolver: zodResolver(reauthSchema),
    defaultValues: { password: '', code: '' },
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog !== null && !dialog.open) dialog.showModal();
  }, []);

  const submit = handleSubmit(async ({ password, code }) => {
    setProblem(null);
    try {
      await reauthenticate(password, code === '' ? undefined : code);
      void queryClient.invalidateQueries({ queryKey: qk.me() });
      onDone();
    } catch (error) {
      setProblem(applyApiError(error, setError, ['password']));
    }
  });

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="reauth-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      className="w-full max-w-md rounded-sm border border-line-200 bg-white p-6 shadow-2 backdrop:bg-ink-900/40"
    >
      <h2 id="reauth-title" className="text-2xl">
        Confirm it is you
      </h2>
      <p className="mt-2 text-sm text-ink-600">
        This change needs your password again. Accounts with two-step verification also need a code.
      </p>
      <form onSubmit={submit} noValidate className="mt-5 space-y-4">
        <FormAlert problem={problem} />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          required
          error={errors.password?.message}
          {...register('password')}
        />
        <TextField
          label="Authenticator code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          error={errors.code?.message}
          {...register('code')}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Checking…' : 'Confirm'}
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </dialog>
  );
}
