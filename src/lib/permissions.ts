import { useSessionStore } from '@/stores/sessionStore';

/**
 * Permission checks for the screen (FRONTEND_STRUCTURE.md §13). A Superadmin passes every check;
 * the API answers `GET /admin/auth/me` for one with `'*'` plus every key. Hiding a control is a
 * courtesy — the API refuses a request without the permission whatever the screen shows.
 */
export function can(
  permissions: ReadonlySet<string> | null,
  isSuperadmin: boolean,
  key: string,
): boolean {
  if (isSuperadmin) return true;
  if (permissions === null) return false;
  return permissions.has('*') || permissions.has(key);
}

export function canAny(
  permissions: ReadonlySet<string> | null,
  isSuperadmin: boolean,
  keys: readonly string[],
): boolean {
  return keys.some((key) => can(permissions, isSuperadmin, key));
}

/** The current staff member's check, for components. */
export function usePermission(key: string): boolean {
  return useSessionStore((state) => can(state.permissions, state.user?.isSuperadmin === true, key));
}
