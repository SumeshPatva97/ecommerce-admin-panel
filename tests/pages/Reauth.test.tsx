import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { ReauthCancelled, ReauthProvider, useReauth } from '@/features/auth';
import { api, tokenStore } from '@/lib/apiClient';

import { envelope, errorEnvelope } from '../msw/fixtures';
import { API, callsTo, http, HttpResponse, record, server } from '../msw/server';

/** A critical operation the API refuses until the staff member confirmed their password. */
function Critical() {
  const withReauth = useReauth();
  const [result, setResult] = useState('');
  return (
    <>
      <button
        type="button"
        onClick={() =>
          withReauth(() => api.post<{ ok: boolean }>('/admin/critical', {})).then(
            () => setResult('done'),
            (error: unknown) =>
              setResult(error instanceof ReauthCancelled ? 'cancelled' : 'failed'),
          )
        }
      >
        Run
      </button>
      <output>{result}</output>
    </>
  );
}

function setup() {
  let confirmed = false;
  tokenStore.set('access-1');
  server.use(
    http.post(`${API}/admin/critical`, async ({ request }) => {
      await record(request);
      return confirmed
        ? HttpResponse.json(envelope({ ok: true }))
        : HttpResponse.json(errorEnvelope('REAUTH_REQUIRED', 'Please confirm your password.'), {
            status: 403,
          });
    }),
    http.post(`${API}/admin/auth/reauth`, async ({ request }) => {
      const body = (await record(request)) as { password: string };
      if (body.password !== 'right one') {
        return HttpResponse.json(errorEnvelope('INVALID_CREDENTIALS', 'Password is incorrect.'), {
          status: 401,
        });
      }
      confirmed = true;
      return HttpResponse.json(envelope({ reauthenticated: true }));
    }),
    http.get(`${API}/admin/auth/me`, () => HttpResponse.json(envelope({}))),
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ReauthProvider>
        <Critical />
      </ReauthProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe('re-authentication', () => {
  it('asks for the password and repeats the operation once', async () => {
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Run' }));
    const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
    expect(dialog).toBeInTheDocument();

    await user.type(screen.getByLabelText(/^password/i), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('Password is incorrect.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/auth/refresh')).toHaveLength(0);

    await user.clear(screen.getByLabelText(/^password/i));
    await user.type(screen.getByLabelText(/^password/i), 'right one');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('done')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/critical')).toHaveLength(2);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('gives up without repeating when the staff member cancels', async () => {
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Run' }));
    await screen.findByRole('dialog', { name: 'Confirm it is you' });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('cancelled')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/critical')).toHaveLength(1);
  });
});
