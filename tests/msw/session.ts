/**
 * Staff sessions for tests. Shapes follow ecommerce-api `admin-auth` (controller `loginPayload`,
 * service `me`).
 */
import type { StaffMe, StaffSession } from '@/features/auth';
import type { SessionPayload, SessionUser } from '@/lib/apiClient';

import { envelope, errorEnvelope } from './fixtures';
import { API, http, HttpResponse, record, seen, server, unauthenticated } from './server';

export const STAFF_ID = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
export const CHALLENGE_ID = 'bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb';

export const superadmin: SessionUser = {
  id: STAFF_ID,
  firstName: 'Asha',
  lastName: 'Rao',
  email: 'asha@example.com',
  isSuperadmin: true,
  roles: [],
};

export const catalogManager: SessionUser = {
  id: 'cccccccc-1111-4111-8111-cccccccccccc',
  firstName: 'Ravi',
  lastName: null,
  email: 'ravi@example.com',
  isSuperadmin: false,
  roles: [{ id: 'r-1', code: 'CATALOG_MANAGER', name: 'Catalog manager', isSystem: true }],
};

export function sessionPayload(
  user: SessionUser = superadmin,
  accessToken = 'access-1',
): SessionPayload {
  return { accessToken, tokenType: 'Bearer', expiresIn: 900, user };
}

export function meOf(user: SessionUser, permissions: string[]): StaffMe {
  return {
    user: {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      isSuperadmin: user.isSuperadmin,
      status: 'ACTIVE',
      mfaEnabled: user.isSuperadmin,
      lastLoginAt: '2026-12-24T09:30:00.000Z',
    },
    roles: user.roles,
    permissions,
    deniedOverrides: [],
    session: { id: 's-1', reauthenticatedAt: null, reauthValidUntil: null, expiresAt: null },
  };
}

export const thisDevice: StaffSession = {
  sessionId: 'dddddddd-1111-4111-8111-dddddddddddd',
  deviceLabel: 'Chrome on Windows',
  ipAddress: '127.0.0.1',
  createdAt: '2026-12-24T09:30:00.000Z',
  lastUsedAt: '2026-12-24T10:00:00.000Z',
  expiresAt: '2027-01-07T09:30:00.000Z',
  current: true,
};

export const otherDevice: StaffSession = {
  ...thisDevice,
  sessionId: 'eeeeeeee-1111-4111-8111-eeeeeeeeeeee',
  deviceLabel: 'Safari on iPhone',
  current: false,
};

const authed = (request: Request): boolean =>
  (request.headers.get('authorization') ?? '').startsWith('Bearer access-');

/** The staff member's own endpoints, answering only with a token. */
function selfService(user: SessionUser, permissions: string[]) {
  let sessions = [thisDevice, otherDevice];
  return [
    http.get(`${API}/admin/auth/me`, ({ request }) => {
      seen(request);
      return authed(request)
        ? HttpResponse.json(envelope(meOf(user, permissions)))
        : unauthenticated();
    }),
    http.get(`${API}/admin/auth/sessions`, ({ request }) => {
      seen(request);
      return authed(request) ? HttpResponse.json(envelope(sessions)) : unauthenticated();
    }),
    http.delete(`${API}/admin/auth/sessions/:sessionId`, async ({ request, params }) => {
      await record(request);
      sessions = sessions.filter((s) => s.sessionId !== params.sessionId);
      return HttpResponse.json(envelope({ revoked: true }));
    }),
    http.post(`${API}/admin/auth/logout`, async ({ request }) => {
      await record(request);
      return HttpResponse.json(envelope({ loggedOut: true }));
    }),
  ];
}

/** A staff member whose refresh cookie is still valid when the page loads. */
export function signedIn(user: SessionUser = superadmin, permissions: string[] = ['*']): void {
  server.use(
    http.post(`${API}/admin/auth/refresh`, async ({ request }) => {
      await record(request);
      return HttpResponse.json(envelope(sessionPayload(user)));
    }),
    ...selfService(user, permissions),
  );
}

/**
 * Nobody is signed in; `POST /admin/auth/login` answers as `outcome` says. The right password is
 * "correct horse"; anything else is refused like the API does (401, one generic message).
 */
export function loginAnswers(
  outcome: 'session' | 'mfa' | 'enrol',
  user: SessionUser = superadmin,
  permissions: string[] = ['*'],
): void {
  const refused = () =>
    HttpResponse.json(errorEnvelope('INVALID_CREDENTIALS', 'Email or password is incorrect.'), {
      status: 401,
    });
  server.use(
    http.post(`${API}/admin/auth/login`, async ({ request }) => {
      const body = (await record(request)) as { password?: string };
      if (body.password !== 'correct horse') return refused();
      if (outcome === 'mfa') {
        return HttpResponse.json(
          envelope({ mfaRequired: true, mfaChallengeId: CHALLENGE_ID, expiresIn: 300 }),
        );
      }
      if (outcome === 'enrol') {
        return HttpResponse.json(
          envelope({ mfaEnrollmentRequired: true, enrollmentToken: 'enrol-token', expiresIn: 900 }),
        );
      }
      return HttpResponse.json(envelope(sessionPayload(user)));
    }),
    http.post(`${API}/admin/auth/mfa/verify`, async ({ request }) => {
      const body = (await record(request)) as { totpCode?: string };
      if (body.totpCode !== '123456') {
        return HttpResponse.json(errorEnvelope('MFA_INVALID', 'The code is not valid.'), {
          status: 401,
        });
      }
      return HttpResponse.json(envelope(sessionPayload(user)));
    }),
    http.post(`${API}/admin/auth/mfa/enroll`, async ({ request }) => {
      await record(request);
      return HttpResponse.json(
        envelope({
          secret: 'JBSWY3DPEHPK3PXP',
          otpauthUri: 'otpauth://totp/Shop:asha%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Shop',
          expiresIn: 600,
          issuer: 'Shop',
          accountLabel: user.email,
        }),
      );
    }),
    http.post(`${API}/admin/auth/mfa/confirm`, async ({ request }) => {
      const body = (await record(request)) as { totpCode?: string };
      if (body.totpCode !== '123456') {
        return HttpResponse.json(errorEnvelope('MFA_INVALID', 'The code is not valid.'), {
          status: 401,
        });
      }
      return HttpResponse.json(envelope(sessionPayload(user)));
    }),
    ...selfService(user, permissions),
  );
}
