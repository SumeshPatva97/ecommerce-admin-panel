import { createElement, Fragment, useMemo, type ReactNode } from 'react';

import { isCloudinaryUrl } from '../types';

/**
 * A safe preview of page HTML. The HTML is parsed into a separate, inert document and only the
 * API's allow-listed tags are rebuilt as React elements, the way the storefront does it; no
 * markup is ever inserted as it came and no attribute is copied over. Links are shown, not
 * followed (their address is in the tooltip), so a click in the preview never leaves the panel.
 */
const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const MAX_DEPTH = 40;

const TAG_CLASSES: ReadonlyMap<string, string> = new Map([
  ['p', 'mb-4'],
  ['h2', 'mb-3 mt-8 text-2xl first:mt-0'],
  ['h3', 'mb-2 mt-6 text-xl'],
  ['h4', 'mb-2 mt-4 font-body text-base font-semibold'],
  ['ul', 'mb-4 list-disc pl-6'],
  ['ol', 'mb-4 list-decimal pl-6'],
  ['li', 'mb-1'],
  ['strong', 'font-semibold'],
  ['em', 'italic'],
  ['blockquote', 'mb-4 border-l-2 border-line-400 pl-4 italic text-ink-600'],
  ['thead', ''],
  ['tbody', ''],
  ['tr', ''],
  ['th', 'border border-line-200 px-3 py-2 font-semibold'],
  ['td', 'border border-line-200 px-3 py-2 align-top'],
]);
const REMOVED: ReadonlySet<string> = new Set([
  'script',
  'style',
  'textarea',
  'option',
  'select',
  'noscript',
  'iframe',
  'frame',
  'frameset',
  'svg',
  'math',
  'form',
  'template',
  'object',
  'embed',
  'title',
]);
const NO_TEXT_CHILDREN: ReadonlySet<string> = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr']);

function children(parent: Node, depth: number): ReactNode[] {
  const skipText = NO_TEXT_CHILDREN.has(parent.nodeName.toLowerCase());
  const out: ReactNode[] = [];
  parent.childNodes.forEach((child, index) => {
    if (skipText && child.nodeType === TEXT_NODE) return;
    const node = convert(child, depth, index);
    if (node !== null) out.push(node);
  });
  return out;
}

function convert(node: Node, depth: number, key: number): ReactNode {
  if (node.nodeType === TEXT_NODE) return node.textContent;
  if (node.nodeType !== ELEMENT_NODE) return null;
  const element = node as Element;
  const tag = element.tagName.toLowerCase();
  if (REMOVED.has(tag)) return null;
  if (depth >= MAX_DEPTH) return element.textContent;
  if (tag === 'br') return createElement('br', { key });
  if (tag === 'img') {
    const src = element.getAttribute('src') ?? '';
    if (!isCloudinaryUrl(src)) return null;
    return createElement('img', {
      key,
      src,
      alt: element.getAttribute('alt') ?? '',
      loading: 'lazy',
      className: 'my-4 h-auto max-w-full rounded-sm',
    });
  }
  const inner = children(element, depth + 1);
  if (tag === 'a') {
    return createElement(
      'span',
      { key, title: element.getAttribute('href') ?? '', className: 'text-wine-700 underline' },
      inner,
    );
  }
  if (tag === 'table') {
    return createElement(
      'div',
      { key, className: 'mb-4 overflow-x-auto' },
      createElement('table', { className: 'w-full border-collapse text-left text-sm' }, inner),
    );
  }
  if (tag === 'tfoot') return createElement('tbody', { key }, inner);
  const classes = TAG_CLASSES.get(tag);
  if (classes === undefined) return createElement(Fragment, { key }, inner);
  return createElement(tag, classes === '' ? { key } : { key, className: classes }, inner);
}

export function RichTextPreview({ html, label }: { html: string; label: string }) {
  const content = useMemo(() => {
    const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html');
    if (doc.body.nodeName.toLowerCase() !== 'body') return [];
    return children(doc.body, 0);
  }, [html]);
  const empty = html.trim() === '';
  return (
    <section
      aria-label={label}
      className="max-h-[32rem] overflow-y-auto break-words border border-line-200 bg-white p-4 text-base leading-relaxed"
    >
      {empty ? <p className="text-ink-600">Nothing to show yet.</p> : content}
    </section>
  );
}
