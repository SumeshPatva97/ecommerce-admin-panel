import { ApiError, BAD_RESPONSE, NETWORK_ERROR, TIMEOUT, isApiError } from './errors';
import { refreshSession } from './refresh';
import { tokenStore } from './tokenStore';
import {
  buildUrl,
  isAuthPath,
  rawRequest,
  type ApiResult,
  type HttpMethod,
  type RequestOptions,
} from './transport';

export { buildUrl, type ApiResult, type RequestOptions };

/**
 * Rule 1 of FRONTEND_STRUCTURE.md §11.3: only a 401 may lead to a refresh — `TOKEN_EXPIRED`, or
 * `UNAUTHENTICATED` when a token was actually sent. The auth endpoints themselves never do (a
 * wrong password is also a 401), and a 403 never does.
 */
function mayRefresh(
  error: unknown,
  path: string,
  sentToken: string | null,
  credentialCheck = false,
): boolean {
  if (!isApiError(error) || error.status !== 401 || isAuthPath(path)) return false;
  if (error.code === 'TOKEN_EXPIRED') return true;
  return error.code === 'UNAUTHENTICATED' && sentToken !== null && !credentialCheck;
}

/**
 * A request with the session kept alive: when the access token has expired, the session is
 * refreshed once (shared by every request that hit the same wall) and the request is repeated
 * exactly once. If the refresh fails, the caller gets the original 401.
 */
export async function apiRequest<T, M = unknown>(
  method: HttpMethod,
  path: string,
  options: RequestOptions = {},
): Promise<ApiResult<T, M>> {
  const sentToken = tokenStore.get();
  try {
    return await rawRequest<T, M>(method, path, options);
  } catch (error) {
    if (!mayRefresh(error, path, sentToken, options.credentialCheck)) throw error;
    // Another request may already have brought a new token: then repeating is enough.
    if (tokenStore.get() === sentToken) {
      try {
        await refreshSession();
      } catch {
        throw error;
      }
    }
    return rawRequest<T, M>(method, path, options);
  }
}

type BodyOptions = Omit<RequestOptions, 'body'>;

export const api = {
  get: <T, M = unknown>(path: string, options?: BodyOptions) =>
    apiRequest<T, M>('GET', path, options),
  post: <T, M = unknown>(path: string, body?: unknown, options?: BodyOptions) =>
    apiRequest<T, M>('POST', path, { ...options, body }),
  put: <T, M = unknown>(path: string, body?: unknown, options?: BodyOptions) =>
    apiRequest<T, M>('PUT', path, { ...options, body }),
  patch: <T, M = unknown>(path: string, body?: unknown, options?: BodyOptions) =>
    apiRequest<T, M>('PATCH', path, { ...options, body }),
  delete: <T, M = unknown>(path: string, options?: BodyOptions) =>
    apiRequest<T, M>('DELETE', path, options),
};

type DownloadOptions = {
  /** `POST` with a JSON body for exports that take filters (the audit-log CSV). */
  method?: 'GET' | 'POST';
  body?: unknown;
  timeoutMs?: number;
};

/**
 * A file from the API (a PDF, a CSV export): same headers and the same one-time refresh, but the
 * answer is binary. An error answer is still the JSON envelope.
 */
export async function apiDownload(path: string, options: DownloadOptions = {}): Promise<Blob> {
  const { method = 'GET', body, timeoutMs = 60_000 } = options;
  const attempt = async (): Promise<Response> => {
    const requestId = crypto.randomUUID();
    const headers: Record<string, string> = { 'X-Client': 'admin', 'X-Request-Id': requestId };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const token = tokenStore.get();
    if (token !== null) headers.Authorization = `Bearer ${token}`;
    try {
      return await fetch(buildUrl(path), {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        credentials: 'omit',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
      throw new ApiError(
        timedOut
          ? { status: 0, code: TIMEOUT, message: 'The download took too long.', requestId }
          : { status: 0, code: NETWORK_ERROR, message: 'Could not reach the server.', requestId },
      );
    }
  };
  const toError = async (response: Response): Promise<ApiError> => {
    const body = (await response.json().catch(() => undefined)) as
      { error?: { code?: string; message?: string }; requestId?: string } | undefined;
    return new ApiError({
      status: response.status,
      code: body?.error?.code ?? BAD_RESPONSE,
      message: body?.error?.message ?? 'The file could not be downloaded.',
      requestId: body?.requestId ?? response.headers.get('x-request-id'),
    });
  };

  const sentToken = tokenStore.get();
  let response = await attempt();
  if (response.status === 401 && sentToken !== null) {
    const error = await toError(response);
    if (!mayRefresh(error, path, sentToken)) throw error;
    if (tokenStore.get() === sentToken) {
      try {
        await refreshSession();
      } catch {
        throw error;
      }
    }
    response = await attempt();
  }
  if (!response.ok) throw await toError(response);
  return response.blob();
}
