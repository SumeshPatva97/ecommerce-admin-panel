import { z } from 'zod';

import type { SessionPayload, StaffRole } from '@/lib/apiClient';

/**
 * Staff authentication as the API defines it (ecommerce-api `admin-auth`, API_DOCUMENTATION.md
 * §4.1). A sign-in ends in one of three ways: a session; a 6-digit code from the authenticator
 * app (MFA is on); or setting up the authenticator first (MFA is mandatory for Superadmin and
 * the ADMIN role and not yet set up).
 */
export type MfaChallenge = { mfaRequired: true; mfaChallengeId: string; expiresIn: number };
export type MfaEnrollmentRequired = {
  mfaEnrollmentRequired: true;
  enrollmentToken: string;
  expiresIn: number;
};
export type LoginOutcome = SessionPayload | MfaChallenge | MfaEnrollmentRequired;

export const isMfaChallenge = (outcome: LoginOutcome): outcome is MfaChallenge =>
  'mfaRequired' in outcome;
export const isEnrollmentRequired = (outcome: LoginOutcome): outcome is MfaEnrollmentRequired =>
  'mfaEnrollmentRequired' in outcome;

/** `POST /admin/auth/mfa/enroll`: the secret is shown once, for manual entry. */
export type MfaEnrollment = {
  secret: string;
  otpauthUri: string;
  expiresIn: number;
  issuer: string;
  accountLabel: string;
};

export type StaffStatus = 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED' | 'DISABLED';

/** `GET /admin/auth/me`. */
export type StaffMe = {
  user: {
    id: string;
    firstName: string;
    lastName: string | null;
    email: string;
    isSuperadmin: boolean;
    status: StaffStatus;
    mfaEnabled: boolean;
    lastLoginAt: string | null;
  };
  roles: StaffRole[];
  /** Effective permission keys; a Superadmin gets `'*'` plus every key. */
  permissions: string[];
  deniedOverrides: string[];
  session: {
    id: string;
    reauthenticatedAt: string | null;
    /** While set and in the future, critical operations go through without asking again. */
    reauthValidUntil: string | null;
    expiresAt: string | null;
  };
};

/** One row of `GET /admin/auth/sessions`. */
export type StaffSession = {
  sessionId: string;
  deviceLabel: string;
  ipAddress: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
};

const email = z
  .string()
  .trim()
  .min(1, 'Enter your email address.')
  .email('Enter a valid email address.');
const password = z.string().min(1, 'Enter your password.');
const code = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit code from your authenticator app.');

export const loginSchema = z.object({ email, password });
export type LoginValues = z.infer<typeof loginSchema>;

export const codeSchema = z.object({ code });
export type CodeValues = z.infer<typeof codeSchema>;

export const emailSchema = z.object({ email });
export type EmailValues = z.infer<typeof emailSchema>;

/** The API checks the password policy itself; its answer is put on the field. */
const newPassword = z.string().min(1, 'Choose a password.');
export const newPasswordSchema = z
  .object({ newPassword, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, {
    path: ['confirm'],
    message: 'The two passwords are not the same.',
  });
export type NewPasswordValues = z.infer<typeof newPasswordSchema>;

export const changePasswordSchema = z
  .object({ currentPassword: password, newPassword, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, {
    path: ['confirm'],
    message: 'The two passwords are not the same.',
  });
export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

export const reauthSchema = z.object({
  password,
  code: z.union([z.literal(''), code]),
});
export type ReauthValues = z.infer<typeof reauthSchema>;
