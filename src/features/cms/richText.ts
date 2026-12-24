/**
 * The page editor's content model. Pages are stored as HTML (`bodyHtml`), sanitised by the API on
 * save with a fixed allow-list (p, h2–h4, ul, ol, li, strong, em, a, br, blockquote, table…, img
 * from Cloudinary) — the same list the storefront rebuilds (ecommerce-frontend
 * `features/cms/richText.ts`). The editor works on simple blocks and writes only those tags.
 *
 * Inside a text, `**bold**`, `*italic*` and `[words](/path)` mark formatting; a backslash keeps
 * a mark character as it is (`\*`). HTML typed into a text is shown as text, never as markup.
 *
 * Nothing here inserts HTML into the page: `htmlToBlocks` reads the HTML in an inert document
 * made by DOMParser (no scripts run, no images load).
 */
import { isCloudinaryUrl } from './types';
import { isSafeTextHref } from './links';

export type TextBlockKind = 'h2' | 'h3' | 'h4' | 'p' | 'ul' | 'ol' | 'quote';
export type EditorBlock =
  | { id: string; kind: TextBlockKind; text: string }
  | { id: string; kind: 'img'; src: string; alt: string };
export type BlockKind = EditorBlock['kind'];

export const BLOCK_KINDS: { value: BlockKind; label: string }[] = [
  { value: 'p', label: 'Paragraph' },
  { value: 'h2', label: 'Heading' },
  { value: 'h3', label: 'Sub-heading' },
  { value: 'h4', label: 'Small heading' },
  { value: 'ul', label: 'Bulleted list' },
  { value: 'ol', label: 'Numbered list' },
  { value: 'quote', label: 'Quote' },
  { value: 'img', label: 'Image' },
];

let counter = 0;
export const newBlockId = (): string => {
  counter += 1;
  return `b${String(counter)}`;
};

export function emptyBlock(kind: BlockKind): EditorBlock {
  return kind === 'img'
    ? { id: newBlockId(), kind, src: '', alt: '' }
    : { id: newBlockId(), kind, text: '' };
}

// Blocks → HTML ---------------------------------------------------------------------------------

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
export const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (c) => ENTITIES[c]!);

/**
 * One text with marks → inline HTML. A mark that is not closed is closed at the end; a link to
 * an address that is not allowed keeps its words and loses the link.
 */
export function inlineToHtml(source: string): string {
  let out = '';
  const open: ('strong' | 'em')[] = [];
  let i = 0;
  const toggle = (tag: 'strong' | 'em') => {
    if (open[open.length - 1] === tag) {
      open.pop();
      out += `</${tag}>`;
    } else if (open.includes(tag)) {
      // Crossed marks (**a *b** c*): the inner one is taken as plain text.
      out += tag === 'strong' ? '**' : '*';
    } else {
      open.push(tag);
      out += `<${tag}>`;
    }
  };
  while (i < source.length) {
    const c = source[i]!;
    if (c === '\\' && i + 1 < source.length && '\\*[]()'.includes(source[i + 1]!)) {
      out += escapeHtml(source[i + 1]!);
      i += 2;
    } else if (c === '*' && source[i + 1] === '*') {
      toggle('strong');
      i += 2;
    } else if (c === '*') {
      toggle('em');
      i += 1;
    } else if (c === '[') {
      const link = /^\[((?:\\.|[^\]\\])*)\]\(([^()\s]*)\)/.exec(source.slice(i));
      if (link === null) {
        out += '[';
        i += 1;
        continue;
      }
      const words = escapeHtml(link[1]!.replace(/\\(.)/g, '$1'));
      const href = link[2]!;
      out += isSafeTextHref(href) ? `<a href="${escapeHtml(href)}">${words}</a>` : words;
      i += link[0].length;
    } else if (c === '\n') {
      out += '<br>';
      i += 1;
    } else {
      out += escapeHtml(c);
      i += 1;
    }
  }
  while (open.length > 0) out += `</${open.pop()!}>`;
  return out;
}

const lines = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

export function blocksToHtml(blocks: readonly EditorBlock[]): string {
  const parts: string[] = [];
  for (const block of blocks) {
    if (block.kind === 'img') {
      const src = block.src.trim();
      if (isCloudinaryUrl(src)) {
        parts.push(`<p><img src="${escapeHtml(src)}" alt="${escapeHtml(block.alt.trim())}"></p>`);
      }
      continue;
    }
    const text = block.text.trim();
    if (text === '') continue;
    switch (block.kind) {
      case 'h2':
      case 'h3':
      case 'h4':
        parts.push(
          `<${block.kind}>${inlineToHtml(text.replace(/\s*\n\s*/g, ' '))}</${block.kind}>`,
        );
        break;
      case 'p':
        // A blank line starts a new paragraph; a single line break stays a line break.
        for (const paragraph of text.split(/\n\s*\n/)) {
          if (paragraph.trim() !== '') parts.push(`<p>${inlineToHtml(paragraph.trim())}</p>`);
        }
        break;
      case 'ul':
      case 'ol':
        parts.push(
          `<${block.kind}>${lines(text)
            .map((line) => `<li>${inlineToHtml(line)}</li>`)
            .join('')}</${block.kind}>`,
        );
        break;
      case 'quote':
        parts.push(`<blockquote>${inlineToHtml(text)}</blockquote>`);
        break;
    }
  }
  return parts.join('\n');
}

// HTML → blocks ---------------------------------------------------------------------------------

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

/** Characters that would be read as marks are kept with a backslash. */
const escapeMarks = (text: string): string => text.replace(/[\\*[\]()]/g, '\\$&');

type Reading = { lossless: boolean };

function inlineOf(node: Node, reading: Reading): string {
  let out = '';
  node.childNodes.forEach((child) => {
    if (child.nodeType === TEXT_NODE) {
      out += escapeMarks((child.textContent ?? '').replace(/\s+/g, ' '));
      return;
    }
    if (child.nodeType !== ELEMENT_NODE) return;
    const element = child as Element;
    const tag = element.tagName.toLowerCase();
    if (tag === 'br') out += '\n';
    else if (tag === 'strong' || tag === 'b') out += `**${inlineOf(element, reading)}**`;
    else if (tag === 'em' || tag === 'i') out += `*${inlineOf(element, reading)}*`;
    else if (tag === 'a') {
      const href = element.getAttribute('href') ?? '';
      const onlyText = [...element.childNodes].every((n) => n.nodeType === TEXT_NODE);
      if (!onlyText || /[\s()]/.test(href) || !isSafeTextHref(href)) reading.lossless = false;
      const words = escapeMarks((element.textContent ?? '').replace(/\s+/g, ' '));
      out += isSafeTextHref(href) && !/[\s()]/.test(href) ? `[${words}](${href})` : words;
    } else {
      reading.lossless = false;
      out += escapeMarks(element.textContent ?? '');
    }
  });
  return out;
}

const tidy = (text: string): string =>
  text
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .trim();

/**
 * Reads stored HTML into blocks. `lossless` is false when the HTML holds something the blocks
 * cannot keep (a table, a list inside a list, an unknown tag): the editor then offers the HTML
 * view instead, so nothing is lost by opening and saving a page.
 */
export function htmlToBlocks(html: string): { blocks: EditorBlock[]; lossless: boolean } {
  const reading: Reading = { lossless: true };
  const blocks: EditorBlock[] = [];
  if (html.trim() === '') return { blocks, lossless: true };
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html');
  if (doc.body.nodeName.toLowerCase() !== 'body') return { blocks, lossless: false };
  const text = (kind: TextBlockKind, value: string) => {
    const cleaned = tidy(value);
    if (cleaned !== '') blocks.push({ id: newBlockId(), kind, text: cleaned });
  };
  const image = (element: Element) => {
    blocks.push({
      id: newBlockId(),
      kind: 'img',
      src: element.getAttribute('src') ?? '',
      alt: element.getAttribute('alt') ?? '',
    });
  };

  doc.body.childNodes.forEach((node) => {
    if (node.nodeType === TEXT_NODE) {
      text('p', escapeMarks(node.textContent ?? ''));
      return;
    }
    if (node.nodeType !== ELEMENT_NODE) return;
    const element = node as Element;
    const tag = element.tagName.toLowerCase();
    switch (tag) {
      case 'h2':
      case 'h3':
      case 'h4':
        text(tag, inlineOf(element, reading));
        break;
      case 'p': {
        const children = [...element.children];
        if (children.length === 1 && children[0]!.tagName.toLowerCase() === 'img') {
          if ((element.textContent ?? '').trim() !== '') reading.lossless = false;
          image(children[0]!);
        } else {
          text('p', inlineOf(element, reading));
        }
        break;
      }
      case 'img':
        image(element);
        break;
      case 'ul':
      case 'ol': {
        const items: string[] = [];
        element.childNodes.forEach((child) => {
          if (child.nodeType === TEXT_NODE) {
            if ((child.textContent ?? '').trim() !== '') reading.lossless = false;
            return;
          }
          const item = child as Element;
          if (item.tagName?.toLowerCase() !== 'li') {
            reading.lossless = false;
            return;
          }
          const line = tidy(inlineOf(item, reading)).replace(/\n/g, ' ');
          if (line !== '') items.push(line);
        });
        text(tag, items.join('\n'));
        break;
      }
      case 'blockquote': {
        const paragraphs = [...element.children].every((c) => c.tagName.toLowerCase() === 'p');
        if (element.children.length > 0 && paragraphs) {
          text('quote', [...element.children].map((p) => inlineOf(p, reading)).join('\n'));
        } else {
          text('quote', inlineOf(element, reading));
        }
        break;
      }
      case 'br':
        break;
      default:
        reading.lossless = false;
    }
  });
  return { blocks, lossless: reading.lossless };
}
