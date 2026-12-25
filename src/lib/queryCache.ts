import type { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * After a record is deleted and the page has moved to its list: refresh the lists, and drop the
 * deleted record's own cache entry only once nothing shows it any more. Removing or invalidating
 * an entry that a mounted page still watches makes TanStack Query fetch it again, which answers
 * 404 for a deleted record (seen in the 2026-12-25 live check: the route change has not always
 * unmounted the detail page when `navigate` resolves). `type: 'inactive'` can never refetch.
 */
export function forgetDeleted(
  queryClient: QueryClient,
  listKey: QueryKey,
  detailKey: QueryKey,
): void {
  void queryClient.cancelQueries({ queryKey: detailKey });
  void queryClient.invalidateQueries({ queryKey: listKey });
  setTimeout(() => {
    queryClient.removeQueries({ queryKey: detailKey, type: 'inactive' });
  }, 0);
}
