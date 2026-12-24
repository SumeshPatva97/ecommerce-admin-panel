const AUTH_PAGES = ['/login', '/forgot-password', '/reset-password', '/accept-invite'];

/**
 * `returnTo` comes from the address bar, so it is only followed when it is a path on this site
 * (FRONTEND_STRUCTURE.md §7 rule 4): one leading slash, no scheme, no `//host`, no backslash
 * tricks, no control characters. A sign-in page is never a destination after signing in.
 */
export function safeReturnTo(raw: string | null | undefined, fallback = '/'): string {
  if (raw === null || raw === undefined) return fallback;
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is refused
  if (!raw.startsWith('/') || raw.startsWith('//') || /[\\\u0000-\u001f]/.test(raw))
    return fallback;
  let url: URL;
  try {
    url = new URL(raw, window.location.origin);
  } catch {
    return fallback;
  }
  if (url.origin !== window.location.origin) return fallback;
  if (AUTH_PAGES.includes(url.pathname)) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** `/login?returnTo=…` for the page the visitor is on. */
export function loginUrl(currentPath: string): string {
  return `/login?returnTo=${encodeURIComponent(currentPath)}`;
}
