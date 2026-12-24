import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { envelope, errorEnvelope } from './fixtures';

export const API = '*/api/v1';

/** Every request the handlers saw, as "path?query" with the parameters sorted by name. */
export const requests: string[] = [];
/** Every request that changes something: method, path and the JSON body that was sent. */
export const calls: { method: string; path: string; body: unknown; headers: Headers }[] = [];
export function resetRequests(): void {
  requests.length = 0;
  calls.length = 0;
}

/** Records a changing request for the test to assert on; returns its body. */
export async function record(request: Request): Promise<unknown> {
  const url = new URL(request.url);
  const body: unknown = await request
    .clone()
    .json()
    .catch(() => undefined);
  calls.push({
    method: request.method,
    path: url.pathname.replace(/^\/api\/v1/, ''),
    body,
    headers: request.headers,
  });
  return body;
}

export const callsTo = (method: string, path: string) =>
  calls.filter((call) => call.method === method && call.path === path);

export function seen(request: Request): URL {
  const url = new URL(request.url);
  url.searchParams.sort();
  requests.push(`${url.pathname.replace(/^\/api\/v1/, '')}${url.search}`);
  return url;
}

export const unauthenticated = () =>
  HttpResponse.json(errorEnvelope('UNAUTHENTICATED', 'Please sign in to continue.'), {
    status: 401,
  });

/** Nobody is signed in unless a test says so (tests/msw/staff.ts). */
export const handlers = [
  http.post(`${API}/admin/auth/refresh`, async ({ request }) => {
    await record(request);
    return unauthenticated();
  }),
  // The start page shows the dashboard (AD-8); an empty summary unless a test says otherwise.
  http.get(`${API}/admin/dashboard/summary`, () =>
    HttpResponse.json(
      envelope({
        range: { from: '2026-12-24', to: '2026-12-24', timezone: 'Asia/Kolkata' },
        generatedAt: '2026-12-24T06:30:00.000Z',
        cacheTtlSeconds: 60,
        widgets: [],
      }),
    ),
  ),
];

export const server = setupServer(...handlers);
export { http, HttpResponse };
