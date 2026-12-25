import type { QueryClient } from '@tanstack/react-query';

import {
  isApiError,
  isRetryable,
  onSessionEvent,
  PRIVATE_ROOT,
  qk,
  refreshSession,
  STALE,
  tokenStore,
  type SessionPayload,
  type SessionUser,
} from '@/lib/apiClient';
import { useSessionStore } from '@/stores/sessionStore';

import { getMe, logout } from './api/authApi';

/**
 * The staff session (FRONTEND_STRUCTURE.md §11.2, §11.3): start-up refresh, sign-in, sign-out,
 * the proactive refresh before the access token expires, the effective permissions from
 * `GET /admin/auth/me`, and keeping the other tabs of the browser in step.
 */

type TabMessage = { type: 'login' } | { type: 'logout' };

let queryClient: QueryClient | null = null;
let channel: BroadcastChannel | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let wakeListener: (() => void) | undefined;

const isPrivate = (key: readonly unknown[]): boolean => key[0] === PRIVATE_ROOT;

function summary(user: SessionUser) {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    isSuperadmin: user.isSuperadmin,
    roleCodes: user.roles.map((role) => role.code),
  };
}

function cancelProactiveRefresh(): void {
  clearTimeout(refreshTimer);
  if (wakeListener !== undefined) document.removeEventListener('visibilitychange', wakeListener);
  wakeListener = undefined;
}

/** Refresh about a minute before expiry, and only while the tab is visible. */
function scheduleProactiveRefresh(expiresInSeconds: number): void {
  cancelProactiveRefresh();
  const run = (): void => {
    if (tokenStore.get() !== null) void refreshSession().catch(() => undefined);
  };
  refreshTimer = setTimeout(
    () => {
      if (document.visibilityState === 'visible') {
        run();
        return;
      }
      wakeListener = () => {
        if (document.visibilityState !== 'visible') return;
        cancelProactiveRefresh();
        run();
      };
      document.addEventListener('visibilitychange', wakeListener);
    },
    Math.max(5, expiresInSeconds - 60) * 1000,
  );
}

/** Loads the permissions into the store; the shell waits for them before showing a module. */
export async function loadPermissions(): Promise<void> {
  if (queryClient === null) return;
  try {
    const me = await queryClient.fetchQuery({
      queryKey: qk.me(),
      queryFn: ({ signal }) => getMe(signal),
      staleTime: STALE.me,
    });
    useSessionStore.getState().setPermissions(me.permissions);
  } catch {
    // Without permissions the shell shows nothing it cannot back up; a later refresh retries.
    useSessionStore.getState().setPermissions([]);
  }
}

function startLocalSession(payload: SessionPayload): void {
  const changedUser = useSessionStore.getState().user?.id !== payload.user.id;
  useSessionStore.getState().setAuthenticated(summary(payload.user));
  scheduleProactiveRefresh(payload.expiresIn);
  if (changedUser || useSessionStore.getState().permissions === null) void loadPermissions();
}

function endLocalSession(): void {
  cancelProactiveRefresh();
  tokenStore.clear();
  useSessionStore.getState().setAnonymous();
  // Nothing of the previous staff member may stay on screen or in the cache.
  queryClient?.removeQueries({ predicate: (query) => isPrivate(query.queryKey) });
}

/** Wires the session to the query cache and to the other tabs. Returns the undo. */
export function initSession(client: QueryClient): () => void {
  queryClient = client;
  const stopListening = onSessionEvent((event) => {
    if (event.type === 'refreshed') startLocalSession(event.payload);
    else endLocalSession();
  });
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('adm-auth');
    channel.onmessage = (message: MessageEvent<TabMessage>) => {
      if (message.data.type === 'logout') endLocalSession();
      else if (useSessionStore.getState().status !== 'authenticated') void bootstrapSession();
    };
  }
  return () => {
    stopListening();
    cancelProactiveRefresh();
    channel?.close();
    channel = null;
    queryClient = null;
  };
}

/** Waits before repeating a start-up refresh that failed for a reason other than "no session". */
export const BOOTSTRAP_RETRY_DELAYS_MS = [1000, 3000, 6000];

const isTransient = (error: unknown): boolean =>
  isRetryable(error) || (isApiError(error) && error.status === 429);

/**
 * On page load the access token is gone by design; the refresh cookie brings a new one. A busy
 * server (429), a 5xx or a network failure says nothing about the session, so the refresh is
 * repeated a few times before the sign-in page shows; 401/403 means there is no session.
 */
export async function bootstrapSession(
  delays: readonly number[] = BOOTSTRAP_RETRY_DELAYS_MS,
): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await refreshSession();
      return;
    } catch (error) {
      const delay = delays[attempt];
      if (!isTransient(error) || delay === undefined) break;
      await new Promise((resolve) => setTimeout(resolve, delay));
      if (useSessionStore.getState().status === 'authenticated') return;
    }
  }
  if (useSessionStore.getState().status !== 'authenticated') {
    useSessionStore.getState().setAnonymous();
  }
}

/** After a sign-in step answered with a session. */
export function signIn(payload: SessionPayload): void {
  tokenStore.set(payload.accessToken);
  queryClient?.removeQueries({ predicate: (query) => isPrivate(query.queryKey) });
  useSessionStore.setState({ permissions: null });
  startLocalSession(payload);
  channel?.postMessage({ type: 'login' } satisfies TabMessage);
}

/** Ends the session here and in the other tabs. The API call may fail; the local end may not. */
export async function signOut(): Promise<void> {
  try {
    await logout();
  } catch {
    // The server-side session still expires on its own.
  }
  endLocalSession();
  channel?.postMessage({ type: 'logout' } satisfies TabMessage);
}
