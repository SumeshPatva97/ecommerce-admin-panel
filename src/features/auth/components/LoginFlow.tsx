import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';

import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { PasswordField, TextField } from '@/components/ui/Field';
import { applyApiError, type FormProblem } from '@/lib/forms';

import { confirmMfa, enrollMfa, login, verifyMfa } from '../api/authApi';
import { signIn } from '../session';
import {
  codeSchema,
  isEnrollmentRequired,
  isMfaChallenge,
  loginSchema,
  type CodeValues,
  type LoginValues,
  type MfaEnrollment,
} from '../types';

type Step =
  | { kind: 'password' }
  | { kind: 'code'; challengeId: string }
  | { kind: 'enrol'; enrollmentToken: string; enrollment: MfaEnrollment | null };

/**
 * Staff sign-in. Where the staff member goes next is decided by the guest guard of the route,
 * which sees the session change; this flow only establishes the session. `enrollmentToken` starts
 * at setting up two-step verification (after accepting an invitation).
 */
export function LoginFlow({ enrollmentToken }: { enrollmentToken?: string } = {}) {
  const [step, setStep] = useState<Step>(
    enrollmentToken === undefined
      ? { kind: 'password' }
      : { kind: 'enrol', enrollmentToken, enrollment: null },
  );
  if (step.kind === 'code') {
    return (
      <CodeForm
        intro="Enter the 6-digit code from your authenticator app."
        submitLabel="Verify"
        onCode={async (code) => signIn(await verifyMfa(step.challengeId, code))}
        onBack={() => setStep({ kind: 'password' })}
      />
    );
  }
  if (step.kind === 'enrol') {
    return (
      <Enrolment
        enrollmentToken={step.enrollmentToken}
        enrollment={step.enrollment}
        onEnrollment={(enrollment) => setStep({ ...step, enrollment })}
        onBack={() => setStep({ kind: 'password' })}
      />
    );
  }
  return <PasswordForm onStep={setStep} />;
}

function PasswordForm({ onStep }: { onStep: (step: Step) => void }) {
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    mode: 'onTouched',
    defaultValues: { email: '', password: '' },
  });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const outcome = await login(values);
      if (isMfaChallenge(outcome)) onStep({ kind: 'code', challengeId: outcome.mfaChallengeId });
      else if (isEnrollmentRequired(outcome)) {
        onStep({ kind: 'enrol', enrollmentToken: outcome.enrollmentToken, enrollment: null });
      } else signIn(outcome);
    } catch (error) {
      setProblem(applyApiError(error, setError, ['email', 'password']));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <FormAlert problem={problem} />
      <TextField
        label="Email address"
        type="email"
        autoComplete="username"
        inputMode="email"
        required
        error={errors.email?.message}
        {...register('email')}
      />
      <PasswordField
        label="Password"
        autoComplete="current-password"
        required
        error={errors.password?.message}
        {...register('password')}
      />
      <div className="flex justify-end">
        <Link to="/forgot-password" className="text-sm text-wine-700">
          Forgot password?
        </Link>
      </div>
      <Button type="submit" block disabled={isSubmitting}>
        {isSubmitting ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}

type CodeFormProps = {
  intro: string;
  submitLabel: string;
  onCode: (code: string) => Promise<void>;
  onBack: () => void;
};

function CodeForm({ intro, submitLabel, onCode, onBack }: CodeFormProps) {
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CodeValues>({
    resolver: zodResolver(codeSchema),
    mode: 'onTouched',
    defaultValues: { code: '' },
  });

  const submit = handleSubmit(async ({ code }) => {
    setProblem(null);
    try {
      await onCode(code);
    } catch (error) {
      setProblem(applyApiError(error, setError, ['code']));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <p className="text-sm text-ink-900">{intro}</p>
      <FormAlert problem={problem} />
      <TextField
        label="Authenticator code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        required
        error={errors.code?.message}
        {...register('code')}
      />
      <Button type="submit" block disabled={isSubmitting}>
        {isSubmitting ? 'Checking…' : submitLabel}
      </Button>
      <button type="button" onClick={onBack} className="min-h-11 text-sm text-wine-700 underline">
        Start again
      </button>
    </form>
  );
}

type EnrolmentProps = {
  enrollmentToken: string;
  enrollment: MfaEnrollment | null;
  onEnrollment: (enrollment: MfaEnrollment) => void;
  onBack: () => void;
};

/**
 * Two-step verification is mandatory for this account and not set up yet. The secret is shown
 * once, for typing into the authenticator app (or opening its `otpauth://` link on this device).
 */
function Enrolment({ enrollmentToken, enrollment, onEnrollment, onBack }: EnrolmentProps) {
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [starting, setStarting] = useState(false);

  if (enrollment === null) {
    const start = async (): Promise<void> => {
      setProblem(null);
      setStarting(true);
      try {
        onEnrollment(await enrollMfa(enrollmentToken));
      } catch (error) {
        setProblem(applyApiError(error, () => undefined, []));
      } finally {
        setStarting(false);
      }
    };
    return (
      <div className="space-y-5">
        <p className="text-sm text-ink-900">
          Your account needs two-step verification. You will add it to an authenticator app (for
          example Google Authenticator or Microsoft Authenticator) and then enter a code from it.
        </p>
        <FormAlert problem={problem} />
        <Button block onClick={() => void start()} disabled={starting}>
          {starting ? 'Preparing…' : 'Set up two-step verification'}
        </Button>
        <button type="button" onClick={onBack} className="min-h-11 text-sm text-wine-700 underline">
          Start again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <ol className="list-decimal space-y-2 pl-5 text-sm text-ink-900">
        <li>
          In your authenticator app, add an account with this key ({enrollment.issuer},{' '}
          {enrollment.accountLabel}):
          <code className="mt-2 block select-all break-all rounded-sm bg-blush-100 px-3 py-2 font-mono text-base tracking-wider">
            {enrollment.secret}
          </code>
          <a href={enrollment.otpauthUri} className="mt-1 inline-block text-wine-700 underline">
            Open in an authenticator app on this device
          </a>
        </li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      <CodeForm
        intro="The key is shown only now. Keep the account in your app."
        submitLabel="Turn on and sign in"
        onCode={async (code) => signIn(await confirmMfa(enrollmentToken, code))}
        onBack={onBack}
      />
    </div>
  );
}
