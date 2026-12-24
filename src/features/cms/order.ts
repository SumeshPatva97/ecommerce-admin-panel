/**
 * Banners and blocks have no reorder route: their order is each row's `sortOrder`, changed with
 * PATCH. Moving a row renumbers the group (10, 20, 30, …) and returns only the rows whose number
 * changes, so equal numbers (every new row starts at 0) still end in a clear order.
 */
export function reorderChanges<T extends { id: string; sortOrder: number }>(
  rows: readonly T[],
  index: number,
  by: -1 | 1,
): { id: string; sortOrder: number }[] {
  const next = [...rows];
  const [moved] = next.splice(index, 1);
  if (moved === undefined || index + by < 0 || index + by > rows.length - 1) return [];
  next.splice(index + by, 0, moved);
  return next
    .map((row, i) => ({ id: row.id, sortOrder: (i + 1) * 10, before: row.sortOrder }))
    .filter((row) => row.sortOrder !== row.before)
    .map(({ id, sortOrder }) => ({ id, sortOrder }));
}
