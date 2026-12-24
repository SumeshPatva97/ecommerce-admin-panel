import { describe, expect, it, vi } from 'vitest';

import { API, http, HttpResponse, server } from '../../../tests/msw/server';
import { api, apiRequest, buildUrl } from './client';
import { ApiError, isNotFound, isRetryable } from './errors';
import { tokenStore } from './tokenStore';

describe('buildUrl', () => {
  it('builds an absolute URL and leaves out empty parameters', () => {
    const url = new URL(
      buildUrl('/products', { page: 2, q: '', brand: undefined, sort: null, inStock: false }),
    );
    expect(url.pathname).toBe('/api/v1/products');
    expect(url.search).toBe('?page=2&inStock=false');
  });
});

describe('api.get', () => {
  it('unwraps the envelope and returns data and meta', async () => {
    server.use(
      http.get(`${API}/things`, () =>
        HttpResponse.json({
          success: true,
          data: [1, 2],
          meta: { totalItems: 2 },
          requestId: 'req_1',
        }),
      ),
    );
    await expect(api.get<number[], { totalItems: number }>('/things')).resolves.toEqual({
      data: [1, 2],
      meta: { totalItems: 2 },
    });
  });

  it('sends the client headers and no Authorization while anonymous', async () => {
    let headers = new Headers();
    server.use(
      http.get(`${API}/things`, ({ request }) => {
        headers = request.headers;
        return HttpResponse.json({ success: true, data: null, requestId: 'req_1' });
      }),
    );
    await api.get('/things');
    expect(headers.get('x-client')).toBe('admin');
    expect(headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
    expect(headers.get('authorization')).toBeNull();
    expect(headers.get('content-type')).toBeNull();
  });

  it('sends cookies to the auth paths only', async () => {
    const ok = () => HttpResponse.json({ success: true, data: null, requestId: 'req_1' });
    server.use(http.get(`${API}/things`, ok), http.post(`${API}/admin/auth/refresh`, ok));
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    await api.get('/things');
    await apiRequest('POST', '/admin/auth/refresh');

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[0]?.[1]).toMatchObject({ method: 'GET', credentials: 'omit' });
    expect(fetchSpy.mock.calls[1]?.[1]).toMatchObject({ method: 'POST', credentials: 'include' });
  });

  it('sends the access token when one is held in memory', async () => {
    let authorization: string | null = null;
    server.use(
      http.get(`${API}/things`, ({ request }) => {
        authorization = request.headers.get('authorization');
        return HttpResponse.json({ success: true, data: null, requestId: 'req_1' });
      }),
    );
    tokenStore.set('token-123');
    try {
      await api.get('/things');
    } finally {
      tokenStore.clear();
    }
    expect(authorization).toBe('Bearer token-123');
  });

  it('turns an error envelope into an ApiError with code, status, details and request id', async () => {
    server.use(
      http.get(`${API}/things`, () =>
        HttpResponse.json(
          {
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid.',
              details: [{ field: 'depth', message: 'Too deep.' }],
            },
            requestId: 'req_422',
          },
          { status: 422 },
        ),
      ),
    );
    const error = await api.get('/things').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Invalid.',
      requestId: 'req_422',
      details: [{ field: 'depth', message: 'Too deep.' }],
    });
    expect(isRetryable(error)).toBe(false);
  });

  it('recognises 404 and treats 5xx as worth repeating', async () => {
    server.use(
      http.get(`${API}/missing`, () =>
        HttpResponse.json(
          { success: false, error: { code: 'NOT_FOUND', message: 'No.' }, requestId: 'r' },
          { status: 404 },
        ),
      ),
      http.get(`${API}/broken`, () =>
        HttpResponse.json(
          { success: false, error: { code: 'INTERNAL_ERROR', message: 'Oops.' }, requestId: 'r' },
          { status: 500 },
        ),
      ),
    );
    const missing = await api.get('/missing').catch((e: unknown) => e);
    const broken = await api.get('/broken').catch((e: unknown) => e);
    expect(isNotFound(missing)).toBe(true);
    expect(isRetryable(missing)).toBe(false);
    expect(isRetryable(broken)).toBe(true);
  });

  it('reports an answer that is not an envelope as BAD_RESPONSE', async () => {
    server.use(
      http.get(`${API}/html`, () => new HttpResponse('<html>gateway</html>', { status: 502 })),
    );
    await expect(api.get('/html')).rejects.toMatchObject({ status: 502, code: 'BAD_RESPONSE' });
  });

  it('reports a failed connection as NETWORK_ERROR', async () => {
    server.use(http.get(`${API}/down`, () => HttpResponse.error()));
    const error = await api.get('/down').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
    expect(isRetryable(error)).toBe(true);
  });

  it('gives up after the timeout with TIMEOUT', async () => {
    server.use(
      http.get(`${API}/slow`, async () => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        return HttpResponse.json({ success: true, data: null, requestId: 'r' });
      }),
    );
    await expect(api.get('/slow', { timeoutMs: 20 })).rejects.toMatchObject({
      status: 0,
      code: 'TIMEOUT',
    });
  });

  it('hands a cancellation by the caller back as an abort, not as an ApiError', async () => {
    server.use(
      http.get(`${API}/slow`, async () => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        return HttpResponse.json({ success: true, data: null, requestId: 'r' });
      }),
    );
    const controller = new AbortController();
    const pending = api.get('/slow', { signal: controller.signal }).catch((e: unknown) => e);
    controller.abort();
    const error = await pending;
    expect(error).not.toBeInstanceOf(ApiError);
    expect((error as Error).name).toBe('AbortError');
  });
});
