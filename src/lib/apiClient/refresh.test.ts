import { describe, expect, it } from 'vitest';

import { envelope, errorEnvelope } from '../../../tests/msw/fixtures';
import { API, callsTo, http, HttpResponse, server } from '../../../tests/msw/server';
import { sessionPayload } from '../../../tests/msw/session';
import { api } from './client';
import { onSessionEvent, type SessionEvent } from './refresh';
import { tokenStore } from './tokenStore';

const expired = () =>
  HttpResponse.json(errorEnvelope('TOKEN_EXPIRED', 'Your session has expired.'), { status: 401 });
const refreshOk = (token: string) =>
  http.post(`${API}/admin/auth/refresh`, () =>
    HttpResponse.json(envelope(sessionPayload(undefined, token))),
  );
/** Answers only to the given token; anything else is "expired". Counts the attempts. */
function protectedEndpoint(validToken: string) {
  const tokens: (string | null)[] = [];
  const handler = http.get(`${API}/me/thing`, ({ request }) => {
    const sent = request.headers.get('authorization');
    tokens.push(sent);
    return sent === `Bearer ${validToken}` ? HttpResponse.json(envelope({ ok: true })) : expired();
  });
  return { handler, tokens };
}
function collectEvents(): SessionEvent['type'][] {
  const events: SessionEvent['type'][] = [];
  onSessionEvent((event) => events.push(event.type));
  return events;
}

describe('session refresh on 401', () => {
  it('refreshes once and repeats the request with the new token', async () => {
    const endpoint = protectedEndpoint('access-2');
    let refreshes = 0;
    server.use(
      endpoint.handler,
      http.post(`${API}/admin/auth/refresh`, ({ request }) => {
        refreshes += 1;
        // The refresh travels with the cookie and the headers the API's origin guard needs.
        expect(request.headers.get('x-client')).toBe('admin');
        return HttpResponse.json(envelope(sessionPayload(undefined, 'access-2')));
      }),
    );
    tokenStore.set('access-1');
    const events = collectEvents();

    await expect(api.get('/me/thing')).resolves.toMatchObject({ data: { ok: true } });

    expect(refreshes).toBe(1);
    expect(endpoint.tokens).toEqual(['Bearer access-1', 'Bearer access-2']);
    expect(tokenStore.get()).toBe('access-2');
    expect(events).toEqual(['refreshed']);
  });

  it('shares one refresh between requests that fail at the same time', async () => {
    const endpoint = protectedEndpoint('access-2');
    let refreshes = 0;
    server.use(
      endpoint.handler,
      http.post(`${API}/admin/auth/refresh`, async () => {
        refreshes += 1;
        await new Promise((resolve) => setTimeout(resolve, 30));
        return HttpResponse.json(envelope(sessionPayload(undefined, 'access-2')));
      }),
    );
    tokenStore.set('access-1');

    const results = await Promise.all([
      api.get('/me/thing'),
      api.get('/me/thing'),
      api.get('/me/thing'),
    ]);

    expect(results).toHaveLength(3);
    expect(refreshes).toBe(1);
    expect(endpoint.tokens.filter((t) => t === 'Bearer access-2')).toHaveLength(3);
  });

  it('ends the session and hands back the original 401 when the refresh is refused', async () => {
    const endpoint = protectedEndpoint('never');
    server.use(endpoint.handler);
    tokenStore.set('access-1');
    const events = collectEvents();

    await expect(api.get('/me/thing')).rejects.toMatchObject({
      status: 401,
      code: 'TOKEN_EXPIRED',
    });

    expect(endpoint.tokens).toEqual(['Bearer access-1']);
    expect(tokenStore.get()).toBeNull();
    expect(events).toEqual(['ended']);
  });

  it('keeps the session when the refresh only failed to reach the server', async () => {
    const endpoint = protectedEndpoint('never');
    server.use(
      endpoint.handler,
      http.post(`${API}/admin/auth/refresh`, () => HttpResponse.error()),
    );
    tokenStore.set('access-1');
    const events = collectEvents();

    await expect(api.get('/me/thing')).rejects.toMatchObject({ status: 401 });

    expect(tokenStore.get()).toBe('access-1');
    expect(events).toEqual([]);
  });

  it('repeats a request at most once', async () => {
    const endpoint = protectedEndpoint('never');
    server.use(endpoint.handler, refreshOk('access-2'));
    tokenStore.set('access-1');

    await expect(api.get('/me/thing')).rejects.toMatchObject({
      status: 401,
      code: 'TOKEN_EXPIRED',
    });
    expect(endpoint.tokens).toEqual(['Bearer access-1', 'Bearer access-2']);
  });

  it('does not refresh for a wrong password: the auth endpoints never trigger it', async () => {
    server.use(
      http.post(`${API}/admin/auth/login`, () =>
        HttpResponse.json(errorEnvelope('UNAUTHENTICATED', 'The email or password is incorrect.'), {
          status: 401,
        }),
      ),
    );
    tokenStore.set('access-1');

    await expect(
      api.post('/admin/auth/login', { email: 'a@b.co', password: 'x' }),
    ).rejects.toMatchObject({
      status: 401,
      message: 'The email or password is incorrect.',
    });
    expect(callsTo('POST', '/admin/auth/refresh')).toHaveLength(0);
    expect(tokenStore.get()).toBe('access-1');
  });

  it('takes a 401 from a password check as the answer, but still renews an expired token there', async () => {
    let attempts = 0;
    server.use(
      http.post(`${API}/me/change-password`, () => {
        attempts += 1;
        return HttpResponse.json(errorEnvelope('UNAUTHENTICATED', 'The password is incorrect.'), {
          status: 401,
        });
      }),
      http.post(`${API}/me/expired-check`, ({ request }) =>
        request.headers.get('authorization') === 'Bearer access-2'
          ? HttpResponse.json(envelope({ ok: true }))
          : expired(),
      ),
      refreshOk('access-2'),
    );
    tokenStore.set('access-1');

    await expect(
      api.post('/me/change-password', { currentPassword: 'x' }, { credentialCheck: true }),
    ).rejects.toMatchObject({ status: 401, message: 'The password is incorrect.' });
    expect(attempts).toBe(1);
    expect(tokenStore.get()).toBe('access-1');

    await expect(
      api.post('/me/expired-check', {}, { credentialCheck: true }),
    ).resolves.toMatchObject({ data: { ok: true } });
    expect(tokenStore.get()).toBe('access-2');
  });

  it('does not refresh when no token was sent, nor for a 403', async () => {
    server.use(
      http.get(`${API}/me/thing`, () =>
        HttpResponse.json(errorEnvelope('UNAUTHENTICATED', 'Please sign in to continue.'), {
          status: 401,
        }),
      ),
      http.get(`${API}/me/forbidden`, () =>
        HttpResponse.json(errorEnvelope('FORBIDDEN', 'Not allowed.'), { status: 403 }),
      ),
    );

    await expect(api.get('/me/thing')).rejects.toMatchObject({ status: 401 });
    tokenStore.set('access-1');
    await expect(api.get('/me/forbidden')).rejects.toMatchObject({ status: 403 });

    expect(callsTo('POST', '/admin/auth/refresh')).toHaveLength(0);
  });
});
