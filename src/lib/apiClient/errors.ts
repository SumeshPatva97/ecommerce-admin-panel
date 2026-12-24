import type { ApiErrorDetail } from '@/types/api';

/** Codes the client itself raises; every other code comes from the API (PROJECT_CONTEXT §8). */
export const NETWORK_ERROR = 'NETWORK_ERROR';
export const TIMEOUT = 'TIMEOUT';
export const BAD_RESPONSE = 'BAD_RESPONSE';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: readonly ApiErrorDetail[];
  readonly requestId: string | null;

  constructor(input: {
    status: number;
    code: string;
    message: string;
    details?: readonly ApiErrorDetail[];
    requestId?: string | null;
  }) {
    super(input.message);
    this.name = 'ApiError';
    this.status = input.status;
    this.code = input.code;
    this.details = input.details ?? [];
    this.requestId = input.requestId ?? null;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function isNotFound(error: unknown): boolean {
  return isApiError(error) && error.status === 404;
}

/** A request worth repeating: the network failed, it timed out, or the server answered 5xx. */
export function isRetryable(error: unknown): boolean {
  if (!isApiError(error)) return false;
  return error.code === NETWORK_ERROR || error.code === TIMEOUT || error.status >= 500;
}
