/**
 * Link rules of the CMS screens. A banner link may be a path of the shop (`/collections/bridal`,
 * not `//host`) or an absolute http(s) address; the API narrows the latter further to https on
 * the storefront host. The address is read the way a browser reads it, so "java\nscript:" or a
 * `data:` link never passes.
 */
const SITE_PATH = /^\/(?!\/)[^\s\\]*$/;

export function isSafeHref(raw: string): boolean {
  const href = raw.trim();
  if (SITE_PATH.test(href)) return true;
  try {
    const url = new URL(href);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

/** Links inside page text may also be mailto: or a place on the same page (#faq). */
export function isSafeTextHref(raw: string): boolean {
  const href = raw.trim();
  if (/^#[\w-]+$/.test(href)) return true;
  if (isSafeHref(href)) return true;
  try {
    return new URL(href).protocol === 'mailto:';
  } catch {
    return false;
  }
}
