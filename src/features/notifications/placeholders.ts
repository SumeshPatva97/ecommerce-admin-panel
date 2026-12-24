/**
 * Template placeholders, as ecommerce-api notifications.render.ts reads them: `{{name}}` (email)
 * and `{{1}}` (WhatsApp, positional). The check here only warns early; the API stays the judge
 * (422 `UNKNOWN_VARIABLE`). Pure.
 */
const PLACEHOLDER = /\{\{\s*([A-Za-z][A-Za-z0-9_]*|\d{1,2})\s*\}\}/g;

/** Placeholder names in `template`, deduplicated, in order of appearance. */
export function extractPlaceholders(template: string): string[] {
  const out = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER)) if (match[1] !== undefined) out.add(match[1]);
  return [...out];
}

/** Placeholders not in `allowed` (positional `{{n}}` are never allowed in an email). */
export function unknownPlaceholders(template: string, allowed: readonly string[]): string[] {
  const set = new Set(allowed);
  return extractPlaceholders(template).filter((name) => !set.has(name));
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Sample text that stands in for a placeholder in the preview: `[firstName]`. */
export const sampleValue = (name: string): string => `[${name}]`;

/** The subject line as the customer would see it, with sample values. */
export function previewSubject(subject: string): string {
  return subject
    .replace(PLACEHOLDER, (_whole, name: string) => sampleValue(name))
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

/**
 * A complete HTML document for the email preview frame. The body is the template's HTML (the
 * API sanitises it on save); placeholders become escaped sample text. The frame that shows it is
 * sandboxed without scripts, and this document's own policy blocks every load (scripts, images,
 * fonts, frames, forms), so nothing in a template can reach the network or the admin page.
 */
export function previewDocument(bodyHtml: string): string {
  const body = bodyHtml.replace(
    PLACEHOLDER,
    (_whole, name: string) => `<span class="ph">${escapeHtml(sampleValue(name))}</span>`,
  );
  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none'">`,
    '<style>body{font-family:system-ui,sans-serif;font-size:14px;line-height:1.5;color:#222;margin:16px;word-wrap:break-word}.ph{background:#f6e7ea;padding:0 2px}</style>',
    `</head><body>${body}</body></html>`,
  ].join('');
}
