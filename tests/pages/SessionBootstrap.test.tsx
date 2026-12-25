import { afterEach, describe, expect, it } from 'vitest';

import { bootstrapSession } from '@/features/auth';
import { tokenStore } from '@/lib/apiClient';
import { useSessionStore } from '@/stores/sessionStore';

import { envelope, errorEnvelope } from '../msw/fixtures';
import { API, callsTo, http, HttpResponse, record, server } from '../msw/server';
import { sessionPayload, superadmin } from '../msw/session';

/** Answers the start-up refresh with `answers` in turn (the last one repeats). */
function refreshAnswers(...answers: (number | 'ok')[]) {
  let n = 0;
  server.use(
    http.post(`${API}/admin/auth/refresh`, async ({ request }) => {
      await record(request);
      const answer = answers[Math.min(n, answers.length - 1)];
      n += 1;
      if (answer === 'ok') return HttpResponse.json(envelope(sessionPayload(superadmin)));
      const code =
        answer === 429 ? 'RATE_LIMITED' : answer === 401 ? 'UNAUTHENTICATED' : 'INTERNAL';
      return HttpResponse.json(errorEnvelope(code, 'No.'), { status: answer });
    }),
  );
}

afterEach(() => {
  tokenStore.clear();
  useSessionStore.setState({ status: 'unknown', user: null, permissions: null });
});

describe('start-up session refresh', () => {
  it('repeats the refresh after a busy (429) or failing (5xx) answer and keeps the session', async () => {
    refreshAnswers(429, 503, 'ok');
    await bootstrapSession([5, 5, 5]);
    expect(callsTo('POST', '/admin/auth/refresh')).toHaveLength(3);
    expect(tokenStore.get()).not.toBeNull();
    expect(useSessionStore.getState().status).not.toBe('anonymous');
  });

  it('shows the sign-in page at once when there is no session (401)', async () => {
    refreshAnswers(401);
    await bootstrapSession([5, 5, 5]);
    expect(callsTo('POST', '/admin/auth/refresh')).toHaveLength(1);
    expect(useSessionStore.getState().status).toBe('anonymous');
  });

  it('gives up after the last retry while the server stays busy', async () => {
    refreshAnswers(429);
    await bootstrapSession([5, 5]);
    expect(callsTo('POST', '/admin/auth/refresh')).toHaveLength(3);
    expect(useSessionStore.getState().status).toBe('anonymous');
  });
});
