import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';

import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { PasswordField, TextField } from '@/components/ui/Field';
import { applyApiError, type FormProblem } from '@/lib/forms';

import { acceptInvite, forgotPassword, resetPassword } from '../api/authApi';
import { signIn } from '../session';
import {
  emailSchema,
  isEnrollmentRequired,
  isMfaChallenge,
  newPasswordSchema,
  type EmailValues,
  type NewPasswordValues,
} from '../types';
import { LoginFlow } from './LoginFlow';

/** Always the same answer, whether or not a staff account has that address (R-07). */
export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<EmailValues>({ resolver: zodResolver(emailSchema), defaultValues: { email: '' } });

  if (sent) {
    return (
      <FormAlert tone="success">
        If a staff account uses this address, we have sent a link to reset the password. Check your
        inbox. <Link to="/login">Back to sign in</Link>
      </FormAlert>
    );
  }

  const submit = handleSubmit(async ({ email }) => {
    setProblem(null);
    try {
      await forgotPassword(email);
      setSent(true);
    } catch (error) {
      setProblem(applyApiError(error, setError, ['email']));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <FormAlert problem={problem} />
      <TextField
        label="Email address"
        type="email"
        autoComplete="username"
        required
        error={errors.email?.message}
        {...register('email')}
      />
      <Button type="submit" block disabled={isSubmitting}>
        {isSubmitting ? 'Sending…' : 'Send reset link'}
      </Button>
      <Link to="/login" className="block text-center text-sm text-wine-700">
        Back to sign in
      </Link>
    </form>
  );
}

type NewPasswordProps = {
  token: string;
  /** `reset`: from the forgot-password email; `invite`: from the staff invitation email. */
  purpose: 'reset' | 'invite';
};

/**
 * Sets a password from an emailed link. The API checks the password policy. Accepting an
 * invitation signs the staff member in, or first asks them to set up two-step verification; the
 * guest guard of the route then takes them into the panel.
 */
export function NewPasswordForm({ token, purpose }: NewPasswordProps) {
  const [done, setDone] = useState(false);
  const [enrollmentToken, setEnrollmentToken] = useState<string | null>(null);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<NewPasswordValues>({
    resolver: zodResolver(newPasswordSchema),
    mode: 'onTouched',
    defaultValues: { newPassword: '', confirm: '' },
  });

  if (enrollmentToken !== null) {
    return (
      <div className="space-y-5">
        <FormAlert tone="success">
          Your password is set. Your account needs two-step verification before you can use it.
        </FormAlert>
        <LoginFlow enrollmentToken={enrollmentToken} />
      </div>
    );
  }

  if (done) {
    return (
      <FormAlert tone="success">
        {purpose === 'invite' ? 'Your account is ready.' : 'Your password is changed.'}{' '}
        <Link to="/login">Sign in</Link>
      </FormAlert>
    );
  }

  const submit = handleSubmit(async ({ newPassword }) => {
    setProblem(null);
    try {
      if (purpose === 'reset') {
        await resetPassword(token, newPassword);
        setDone(true);
        return;
      }
      const outcome = await acceptInvite(token, newPassword);
      if (isEnrollmentRequired(outcome)) setEnrollmentToken(outcome.enrollmentToken);
      else if (isMfaChallenge(outcome)) setDone(true);
      else signIn(outcome);
    } catch (error) {
      // The API names the field `password` (invite) or `newPassword` (reset).
      const found = applyApiError(error, setError, ['newPassword'], { password: 'newPassword' });
      setProblem(found);
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <FormAlert problem={problem} />
      <PasswordField
        label="New password"
        autoComplete="new-password"
        required
        hint="At least 10 characters. Avoid a password you use elsewhere."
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
      <Button type="submit" block disabled={isSubmitting}>
        {isSubmitting ? 'Saving…' : purpose === 'invite' ? 'Create my account' : 'Set password'}
      </Button>
    </form>
  );
}
