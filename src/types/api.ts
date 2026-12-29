/** Canonical envelopes — PROJECT_CONTEXT §8, API_DOCUMENTATION §2.2. */
export type PageMeta = {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
};

export type ApiErrorDetail = {
  field?: string;
  code?: string;
  message: string;
  meta?: Record<string, unknown>;
};

export type SuccessEnvelope<T, M = unknown> = {
  success: true;
  data: T;
  meta?: M;
  requestId: string;
};

export type ErrorEnvelope = {
  success: false;
  error: { code: string; message: string; details?: ApiErrorDetail[] };
  requestId: string;
};

/** Money always travels as a string with two decimals, e.g. "1499.00". */
export type Money = string;

export type ImageRef = { url: string } | null;

export type Seo = { title: string | null; description: string | null };
