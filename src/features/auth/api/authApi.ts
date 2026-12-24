import { api, type SessionPayload } from '@/lib/apiClient';

import type { LoginOutcome, LoginValues, MfaEnrollment, StaffMe, StaffSession } from '../types';

/** Staff authentication endpoints (`/api/v1/admin/auth/…`). */

export async function login(values: LoginValues): Promise<LoginOutcome> {
  return (await api.post<LoginOutcome>('/admin/auth/login', values)).data;
}

export async function verifyMfa(mfaChallengeId: string, totpCode: string): Promise<SessionPayload> {
  return (await api.post<SessionPayload>('/admin/auth/mfa/verify', { mfaChallengeId, totpCode }))
    .data;
}

export async function enrollMfa(enrollmentToken: string): Promise<MfaEnrollment> {
  return (await api.post<MfaEnrollment>('/admin/auth/mfa/enroll', { enrollmentToken })).data;
}

export async function confirmMfa(
  enrollmentToken: string,
  totpCode: string,
): Promise<SessionPayload> {
  return (await api.post<SessionPayload>('/admin/auth/mfa/confirm', { enrollmentToken, totpCode }))
    .data;
}

export async function logout(): Promise<void> {
  await api.post('/admin/auth/logout', { allDevices: false });
}

export async function forgotPassword(email: string): Promise<void> {
  await api.post('/admin/auth/forgot-password', { email });
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await api.post('/admin/auth/reset-password', { token, newPassword });
}

/**
 * Sets the password of an invited staff member. Like sign-in, the API answers with a session or,
 * for an account that must have two-step verification, with an enrolment token.
 */
export async function acceptInvite(token: string, password: string): Promise<LoginOutcome> {
  return (await api.post<LoginOutcome>('/admin/auth/accept-invite', { token, password })).data;
}

export async function getMe(signal?: AbortSignal): Promise<StaffMe> {
  return (await api.get<StaffMe>('/admin/auth/me', { signal })).data;
}

/** A wrong password is a 401 here: `credentialCheck` keeps it from ending the session. */
export async function reauthenticate(password: string, totpCode?: string): Promise<void> {
  await api.post(
    '/admin/auth/reauth',
    { password, ...(totpCode === undefined ? {} : { totpCode }) },
    { credentialCheck: true },
  );
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await api.post(
    '/admin/auth/change-password',
    { currentPassword, newPassword, signOutOtherDevices: true },
    { credentialCheck: true },
  );
}

export async function getSessions(signal?: AbortSignal): Promise<StaffSession[]> {
  return (await api.get<StaffSession[]>('/admin/auth/sessions', { signal })).data;
}

export async function revokeSession(sessionId: string): Promise<void> {
  await api.delete(`/admin/auth/sessions/${sessionId}`);
}
