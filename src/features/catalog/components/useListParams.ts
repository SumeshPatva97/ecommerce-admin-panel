import { useSearchParams } from 'react-router';

import { readStatusFilter, type StatusFilter } from '../types';

/**
 * Page, search and status of a master list, kept in the address so a list can be shared and the
 * back button restores it. `extra` names more filters to read as plain strings.
 */
export function useListParams(basePath: string, extra: readonly string[] = []) {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const q = params.get('q')?.trim() ?? '';
  const status: StatusFilter | undefined = readStatusFilter(params.get('status'));
  const filters: Record<string, string> = {};
  for (const key of extra) {
    const value = params.get(key);
    if (value !== null && value !== '') filters[key] = value;
  }

  /** Changes filters and goes back to the first page. */
  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === '') next.delete(key);
      else next.set(key, value);
    }
    next.delete('page');
    setParams(next);
  };
  const hrefFor = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('page');
    else next.set('page', String(n));
    const text = next.toString();
    return text === '' ? basePath : `${basePath}?${text}`;
  };
  const filtered = q !== '' || status !== undefined || Object.keys(filters).length > 0;
  return { params, page, q, status, filters, update, hrefFor, filtered };
}
