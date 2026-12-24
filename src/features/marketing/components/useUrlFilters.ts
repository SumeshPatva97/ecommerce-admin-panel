import { useSearchParams } from 'react-router';

/**
 * Page and filters of a list, kept in the address so a list can be shared and the back button
 * restores it. `keys` names the filters (read as trimmed strings, '' when absent); `pageKey` lets
 * a second list on the same screen keep its own page. Changing a filter goes back to page 1.
 */
export function useUrlFilters<K extends string>(
  basePath: string,
  keys: readonly K[],
  pageKey = 'page',
) {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Math.trunc(Number(params.get(pageKey))) || 1);
  const values = {} as Record<K, string>;
  for (const key of keys) values[key] = params.get(key)?.trim() ?? '';

  const update = (changes: Partial<Record<K, string>>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes) as [string, string | undefined][]) {
      if (value === undefined || value === '') next.delete(key);
      else next.set(key, value);
    }
    next.delete(pageKey);
    setParams(next);
  };
  const hrefFor = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete(pageKey);
    else next.set(pageKey, String(n));
    const text = next.toString();
    return text === '' ? basePath : `${basePath}?${text}`;
  };
  const filtered = keys.some((key) => values[key] !== '');
  return { params, page, values, update, hrefFor, filtered };
}

/** The value when it is one of `allowed`, else undefined (a hand-edited address is ignored). */
export function oneOf<T extends string>(value: string, allowed: readonly T[]): T | undefined {
  return (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}
