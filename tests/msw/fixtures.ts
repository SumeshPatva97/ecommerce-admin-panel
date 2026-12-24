/** The API's response envelopes (API_DOCUMENTATION.md §2) for tests. */
export function envelope<T>(data: T, meta?: unknown) {
  return {
    success: true as const,
    data,
    ...(meta === undefined ? {} : { meta }),
    requestId: 'req_test',
  };
}

export function errorEnvelope(
  code: string,
  message: string,
  details?: { field?: string; code: string; message: string }[],
) {
  return {
    success: false as const,
    error: { code, message, ...(details === undefined ? {} : { details }) },
    requestId: 'req_test_error',
  };
}

export function pageMeta(page: number, limit: number, totalItems: number, extra: object = {}) {
  const totalPages = Math.ceil(totalItems / limit);
  return {
    page,
    limit,
    totalItems,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
    ...extra,
  };
}
