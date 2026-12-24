import { createContext, useContext } from 'react';

/**
 * Re-authentication for critical operations (FRONTEND_STRUCTURE.md §11.5). The API answers such
 * a request with 403 `REAUTH_REQUIRED` when the staff member has not confirmed their password
 * recently; `withReauth` then asks for it and repeats the operation once.
 */
export type WithReauth = <T>(operation: () => Promise<T>) => Promise<T>;

export const ReauthContext = createContext<WithReauth | null>(null);

export class ReauthCancelled extends Error {
  constructor() {
    super('Re-authentication was cancelled.');
    this.name = 'ReauthCancelled';
  }
}

export function useReauth(): WithReauth {
  const value = useContext(ReauthContext);
  if (value === null) throw new Error('useReauth must be used inside ReauthProvider.');
  return value;
}
