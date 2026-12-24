import { Link, useSearchParams } from 'react-router';

import { FormAlert } from '@/components/feedback/FormAlert';
import { PageTitle } from '@/components/ui/PageTitle';
import { AuthCard, ForgotPasswordForm, LoginFlow, NewPasswordForm } from '@/features/auth';

export function LoginPage() {
  return (
    <AuthCard title="Staff sign in">
      <PageTitle title="Sign in" />
      <LoginFlow />
    </AuthCard>
  );
}

export function ForgotPasswordPage() {
  return (
    <AuthCard title="Reset your password">
      <PageTitle title="Reset password" />
      <ForgotPasswordForm />
    </AuthCard>
  );
}

/** `/reset-password?token=` and `/accept-invite?token=` — both set a password from an email. */
export function NewPasswordPage({ purpose }: { purpose: 'reset' | 'invite' }) {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const title = purpose === 'invite' ? 'Set up your account' : 'Choose a new password';
  return (
    <AuthCard title={title}>
      <PageTitle title={title} />
      {token === null || token.trim() === '' ? (
        <FormAlert>
          This link is not complete. Open it again from the email, or{' '}
          <Link to={purpose === 'invite' ? '/login' : '/forgot-password'}>
            {purpose === 'invite' ? 'go to sign in' : 'ask for a new link'}
          </Link>
          .
        </FormAlert>
      ) : (
        <NewPasswordForm token={token} purpose={purpose} />
      )}
    </AuthCard>
  );
}
