import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { envelope, errorEnvelope } from '../msw/fixtures';
import { API, callsTo, http, HttpResponse, server } from '../msw/server';
import {
  CHALLENGE_ID,
  catalogManager,
  loginAnswers,
  sessionPayload,
  signedIn,
} from '../msw/session';
import { renderApp } from '../renderApp';

async function fillLogin(user: ReturnType<typeof renderApp>['user'], password = 'correct horse') {
  await user.type(await screen.findByLabelText(/email address/i), 'asha@example.com');
  await user.type(screen.getByLabelText(/^password/i), password);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('staff sign-in', () => {
  it('sends a visitor without a session to sign in, and back after signing in', async () => {
    loginAnswers('session');
    const { user, location } = renderApp('/profile');
    await screen.findByRole('heading', { name: 'Staff sign in' });
    expect(location()).toBe('/login?returnTo=%2Fprofile');
    await fillLogin(user);
    await screen.findByRole('heading', { level: 1, name: 'Your profile' });
    expect(location()).toBe('/profile');
  });

  it('shows the API refusal of a wrong password and stays on the form', async () => {
    loginAnswers('session');
    const { user } = renderApp('/login');
    await fillLogin(user, 'wrong');
    expect(await screen.findByText('Email or password is incorrect.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/auth/refresh')).toHaveLength(1);
  });

  it('asks for the authenticator code when two-step verification is on', async () => {
    loginAnswers('mfa');
    const { user } = renderApp('/login');
    await fillLogin(user);
    const code = await screen.findByLabelText(/authenticator code/i);
    await user.type(code, '000000');
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('The code is not valid.')).toBeInTheDocument();
    await user.clear(code);
    await user.type(code, '123456');
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    await screen.findByRole('heading', { level: 1, name: /welcome, asha/i });
    expect(callsTo('POST', '/admin/auth/mfa/verify').at(-1)?.body).toEqual({
      mfaChallengeId: CHALLENGE_ID,
      totpCode: '123456',
    });
  });

  it('checks the code format before asking the API', async () => {
    loginAnswers('mfa');
    const { user } = renderApp('/login');
    await fillLogin(user);
    await user.type(await screen.findByLabelText(/authenticator code/i), '12ab');
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByLabelText(/authenticator code/i)).toHaveAccessibleDescription(
      'Enter the 6-digit code from your authenticator app.',
    );
    expect(callsTo('POST', '/admin/auth/mfa/verify')).toHaveLength(0);
  });

  it('sets up two-step verification when the account must have it', async () => {
    loginAnswers('enrol');
    const { user } = renderApp('/login');
    await fillLogin(user);
    await user.click(await screen.findByRole('button', { name: 'Set up two-step verification' }));
    expect(await screen.findByText('JBSWY3DPEHPK3PXP')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/auth/mfa/enroll')[0]?.body).toEqual({
      enrollmentToken: 'enrol-token',
    });
    await user.type(screen.getByLabelText(/authenticator code/i), '123456');
    await user.click(screen.getByRole('button', { name: 'Turn on and sign in' }));
    await screen.findByRole('heading', { level: 1, name: /welcome, asha/i });
    expect(callsTo('POST', '/admin/auth/mfa/confirm')[0]?.body).toEqual({
      enrollmentToken: 'enrol-token',
      totpCode: '123456',
    });
  });

  it('takes a signed-in staff member away from the sign-in page', async () => {
    signedIn();
    const { location } = renderApp('/login');
    await screen.findByRole('heading', { level: 1, name: /welcome, asha/i });
    expect(location()).toBe('/');
  });

  it('signs out here and at the API', async () => {
    signedIn();
    const { user, location } = renderApp('/');
    await screen.findByRole('heading', { level: 1, name: /welcome/i });
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await screen.findByRole('heading', { name: 'Staff sign in' });
    expect(location()).toBe('/login?returnTo=%2F');
    expect(callsTo('POST', '/admin/auth/logout')).toHaveLength(1);
  });
});

describe('passwords by email', () => {
  it('gives the same answer for any address', async () => {
    server.use(
      http.post(`${API}/admin/auth/forgot-password`, () =>
        HttpResponse.json(envelope({ accepted: true }), { status: 202 }),
      ),
    );
    const { user } = renderApp('/forgot-password');
    await user.type(await screen.findByLabelText(/email address/i), 'nobody@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByText(/if a staff account uses this address/i)).toBeInTheDocument();
  });

  it('accepts an invitation and signs the new staff member in', async () => {
    let sent: unknown;
    loginAnswers('session', catalogManager, ['products.export']);
    server.use(
      http.post(`${API}/admin/auth/accept-invite`, async ({ request }) => {
        sent = await request.json();
        const body = sent as { password: string };
        return body.password.length < 10
          ? HttpResponse.json(
              errorEnvelope('VALIDATION_ERROR', 'Check the highlighted fields.', [
                {
                  field: 'password',
                  code: 'PASSWORD_TOO_SHORT',
                  message: 'Password must be at least 10 characters.',
                },
              ]),
              { status: 422 },
            )
          : HttpResponse.json(envelope(sessionPayload(catalogManager)));
      }),
    );
    const { user, location } = renderApp('/accept-invite?token=invite-1');
    const password = await screen.findByLabelText(/^new password/i);
    await user.type(password, 'short');
    await user.type(screen.getByLabelText(/repeat the new password/i), 'short');
    await user.click(screen.getByRole('button', { name: 'Create my account' }));
    expect(password).toHaveAccessibleDescription(
      expect.stringContaining('Password must be at least 10 characters.'),
    );

    await user.clear(password);
    await user.type(password, 'a long enough one');
    await user.clear(screen.getByLabelText(/repeat the new password/i));
    await user.type(screen.getByLabelText(/repeat the new password/i), 'a long enough one');
    await user.click(screen.getByRole('button', { name: 'Create my account' }));
    await screen.findByRole('heading', { level: 1, name: 'Your profile' });
    expect(location()).toBe('/profile');
    expect(sent).toEqual({ token: 'invite-1', password: 'a long enough one' });
  });

  it('takes an invited Superadmin through setting up two-step verification', async () => {
    loginAnswers('enrol');
    server.use(
      http.post(`${API}/admin/auth/accept-invite`, () =>
        HttpResponse.json(
          envelope({ mfaEnrollmentRequired: true, enrollmentToken: 'enrol-token', expiresIn: 900 }),
        ),
      ),
    );
    const { user, location } = renderApp('/accept-invite?token=invite-2');
    await user.type(await screen.findByLabelText(/^new password/i), 'a long enough one');
    await user.type(screen.getByLabelText(/repeat the new password/i), 'a long enough one');
    await user.click(screen.getByRole('button', { name: 'Create my account' }));
    expect(await screen.findByText(/your password is set/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Set up two-step verification' }));
    await user.type(await screen.findByLabelText(/authenticator code/i), '123456');
    await user.click(screen.getByRole('button', { name: 'Turn on and sign in' }));
    await screen.findByRole('heading', { level: 1, name: /welcome, asha/i });
    expect(location()).toBe('/');
  });

  it('explains an incomplete link instead of showing the form', async () => {
    renderApp('/reset-password');
    expect(await screen.findByText(/this link is not complete/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^new password/i)).not.toBeInTheDocument();
  });
});

describe('permissions', () => {
  // products.export opens no page, so there is nowhere to send them but their profile.
  it('sends staff without the dashboard permission to their profile', async () => {
    signedIn(catalogManager, ['products.export']);
    const { location } = renderApp('/');
    await screen.findByRole('heading', { level: 1, name: 'Your profile' });
    expect(location()).toBe('/profile');
    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
  });

  it('shows the dashboard in the menu only with its permission', async () => {
    signedIn(catalogManager, ['dashboard.view']);
    renderApp('/');
    await screen.findByRole('heading', { level: 1, name: /welcome, ravi/i });
    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.queryByText('Superadmin')).not.toBeInTheDocument();
  });
});

describe('profile', () => {
  it('shows the account, and signs out another device', async () => {
    signedIn();
    const { user } = renderApp('/profile');
    expect(await screen.findByText('asha@example.com')).toBeInTheDocument();
    expect(screen.getByText('Superadmin', { selector: 'dd' })).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Sign out Safari on iPhone' }));
    await waitFor(() => expect(screen.queryByText('Safari on iPhone')).not.toBeInTheDocument());
    expect(screen.getByText('(this device)')).toBeInTheDocument();
  });

  it('changes the password; a wrong current password does not end the session', async () => {
    signedIn();
    server.use(
      http.post(`${API}/admin/auth/change-password`, async ({ request }) => {
        const body = (await request.json()) as { currentPassword: string };
        return body.currentPassword === 'old one'
          ? HttpResponse.json(envelope({ changed: true }))
          : HttpResponse.json(
              errorEnvelope('UNAUTHENTICATED', 'Your current password is not correct.'),
              { status: 401 },
            );
      }),
    );
    const { user } = renderApp('/profile');
    await user.type(await screen.findByLabelText(/current password/i), 'not it');
    await user.type(screen.getByLabelText(/^new password/i), 'a new long password');
    await user.type(screen.getByLabelText(/repeat the new password/i), 'a new long password');
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Your current password is not correct.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/auth/refresh')).toHaveLength(1);

    await user.clear(screen.getByLabelText(/current password/i));
    await user.type(screen.getByLabelText(/current password/i), 'old one');
    await user.type(screen.getByLabelText(/^new password/i), 'a new long password');
    await user.type(screen.getByLabelText(/repeat the new password/i), 'a new long password');
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText(/your password is changed/i)).toBeInTheDocument();
  });
});
