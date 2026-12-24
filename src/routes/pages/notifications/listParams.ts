/** Builds list URLs from the current search parameters: empty values drop, page 1 drops. */
export function hrefWith(base: string, params: URLSearchParams, changes: Record<string, string>) {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(changes)) {
    if (value === '' || (key === 'page' && value === '1')) next.delete(key);
    else next.set(key, value);
  }
  const text = next.toString();
  return text === '' ? base : `${base}?${text}`;
}

export const pick = <T extends string>(list: readonly T[], value: string | null): T | undefined =>
  list.find((item) => item === value);

export const inputClass =
  'h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';
