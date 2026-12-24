/** Address helpers of the refund and payment lists. */

/** Sets or drops search parameters and goes back to page 1. */
export function nextParams(params: URLSearchParams, changes: Record<string, string>) {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(changes)) {
    if (value === '') next.delete(key);
    else next.set(key, value);
  }
  next.delete('page');
  return next;
}

export function pageHref(base: string, params: URLSearchParams, page: number): string {
  const next = new URLSearchParams(params);
  if (page === 1) next.delete('page');
  else next.set('page', String(page));
  const text = next.toString();
  return text === '' ? base : `${base}?${text}`;
}

export const countText = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
