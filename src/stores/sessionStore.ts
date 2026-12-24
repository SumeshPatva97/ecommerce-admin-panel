import { create } from 'zustand';

/**
 * Who is using the admin panel (FRONTEND_STRUCTURE.md §9.1). `unknown` lasts from page load until
 * the silent refresh has answered. The effective permissions come from `GET /admin/auth/me` and
 * only decide what the screen offers: the API checks every request on its own. Memory only.
 */
export type StaffSummary = {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string;
  isSuperadmin: boolean;
  /** Codes of the roles held (the API refuses changes to a role one holds oneself). */
  roleCodes: readonly string[];
};

type SessionState = {
  status: 'unknown' | 'anonymous' | 'authenticated';
  user: StaffSummary | null;
  /** null until `/admin/auth/me` has answered for this session. */
  permissions: ReadonlySet<string> | null;
  setAuthenticated: (user: StaffSummary) => void;
  setPermissions: (permissions: readonly string[]) => void;
  setAnonymous: () => void;
};

export const useSessionStore = create<SessionState>((set) => ({
  status: 'unknown',
  user: null,
  permissions: null,
  setAuthenticated: (user) => set({ status: 'authenticated', user }),
  setPermissions: (permissions) => set({ permissions: new Set(permissions) }),
  setAnonymous: () => set({ status: 'anonymous', user: null, permissions: null }),
}));
