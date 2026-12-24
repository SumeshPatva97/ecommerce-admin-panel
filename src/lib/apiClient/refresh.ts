import { isApiError } from './errors';
import { tokenStore } from './tokenStore';
import { rawRequest } from './transport';

export type StaffRole = { id: string; code: string; name: string; isSystem: boolean };

/** The staff member as `POST /admin/auth/login`, `…/mfa/verify` and `…/refresh` describe them. */
export type SessionUser = {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string;
  isSuperadmin: boolean;
  roles: StaffRole[];
};

/** What `POST /admin/auth/login` (without MFA) and `POST /admin/auth/refresh` answer with. */
export type SessionPayload = {
  accessToken: string;
  tokenType: 'Bearer';
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: SessionUser;
};

export type SessionEvent = { type: 'refreshed'; payload: SessionPayload } | { type: 'ended' };

const listeners = new Set<(event: SessionEvent) => void>();

/** The session module listens here; the API client itself knows nothing about stores. */
export function onSessionEvent(listener: (event: SessionEvent) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emit(event: SessionEvent): void {
  for (const listener of listeners) listener(event);
}

type LockManagerLike = { request: <T>(name: string, callback: () => Promise<T>) => Promise<T> };

/**
 * One tab refreshes at a time. Refresh tokens rotate and the API treats a reused one as theft,
 * so two tabs presenting the same cookie at once could end the session for both
 * (FRONTEND_STRUCTURE.md §11.3 rule 6). A browser without the Web Locks API refreshes unguarded.
 */
function withRefreshLock<T>(callback: () => Promise<T>): Promise<T> {
  const locks = (navigator as Navigator & { locks?: LockManagerLike }).locks;
  return locks === undefined ? callback() : locks.request('adm-refresh', callback);
}

let inFlight: Promise<SessionPayload> | null = null;

/**
 * Exchanges the refresh cookie for a new access token. Calls made while one is running share it
 * (single flight). A 401 or 403 answer means there is no session any more: the token is dropped
 * and listeners are told. A network failure says nothing about the session and changes nothing.
 */
export function refreshSession(): Promise<SessionPayload> {
  inFlight ??= withRefreshLock(async () => {
    try {
      const { data } = await rawRequest<SessionPayload>('POST', '/admin/auth/refresh');
      tokenStore.set(data.accessToken);
      emit({ type: 'refreshed', payload: data });
      return data;
    } catch (error) {
      if (isApiError(error) && (error.status === 401 || error.status === 403)) {
        tokenStore.clear();
        emit({ type: 'ended' });
      }
      throw error;
    }
  }).finally(() => {
    inFlight = null;
  });
  return inFlight;
}
