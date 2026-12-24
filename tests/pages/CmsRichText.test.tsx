import { describe, expect, it } from 'vitest';

import {
  blocksToHtml,
  htmlToBlocks,
  inlineToHtml,
  isSafeHref,
  reorderChanges,
} from '@/features/cms';

const IMG = 'https://res.cloudinary.com/shop/image/upload/v1/cms/ring.jpg';

describe('page text marks', () => {
  it('writes bold, italic and allowed links, and escapes everything else', () => {
    expect(inlineToHtml('**Gold** and *silver*')).toBe('<strong>Gold</strong> and <em>silver</em>');
    expect(inlineToHtml('[Care](/pages/jewellery-care) <b>"x"</b> & more')).toBe(
      '<a href="/pages/jewellery-care">Care</a> &lt;b&gt;&quot;x&quot;&lt;/b&gt; &amp; more',
    );
    expect(inlineToHtml('Mail [us](mailto:help@example.com)')).toBe(
      'Mail <a href="mailto:help@example.com">us</a>',
    );
  });

  it('keeps the words of a link to a forbidden address and drops the link', () => {
    expect(inlineToHtml('[click](javascript:alert(1))')).not.toContain('<a');
    expect(inlineToHtml('[click](data:text/html,x)')).toBe('click');
    expect(inlineToHtml('[x](//evil.example)')).toBe('x');
  });

  it('closes open marks, takes crossed ones as text and honours backslashes', () => {
    expect(inlineToHtml('**open')).toBe('<strong>open</strong>');
    expect(inlineToHtml('a\\*b\\*')).toBe('a*b*');
    expect(inlineToHtml('line\nbreak')).toBe('line<br>break');
  });
});

describe('blocks and HTML', () => {
  it('writes only allowed tags and Cloudinary images', () => {
    expect(
      blocksToHtml([
        { id: '1', kind: 'h3', text: 'Care' },
        { id: '2', kind: 'p', text: 'One\n\nTwo' },
        { id: '3', kind: 'ol', text: 'First\n\nSecond' },
        { id: '4', kind: 'quote', text: 'Lovely' },
        { id: '5', kind: 'img', src: IMG, alt: 'A "ring"' },
        { id: '6', kind: 'img', src: 'https://evil.example/x.png', alt: 'x' },
        { id: '7', kind: 'p', text: '   ' },
      ]),
    ).toBe(
      [
        '<h3>Care</h3>',
        '<p>One</p>',
        '<p>Two</p>',
        '<ol><li>First</li><li>Second</li></ol>',
        '<blockquote>Lovely</blockquote>',
        `<p><img src="${IMG}" alt="A &quot;ring&quot;"></p>`,
      ].join('\n'),
    );
  });

  it('reads its own HTML back without loss', () => {
    const html = [
      '<h2>Ring sizes</h2>',
      '<p>Measure <strong>twice</strong>, see <a href="/pages/faq">FAQ</a>. 2 * 3 [sic]</p>',
      '<ul><li>Small</li><li><em>Large</em></li></ul>',
      `<p><img src="${IMG}" alt="Ring"></p>`,
    ].join('\n');
    const read = htmlToBlocks(html);
    expect(read.lossless).toBe(true);
    expect(blocksToHtml(read.blocks)).toBe(html);
  });

  it('reports HTML the blocks cannot keep', () => {
    expect(htmlToBlocks('<table><tr><td>S</td></tr></table>').lossless).toBe(false);
    expect(htmlToBlocks('<ul><li>a<ul><li>b</li></ul></li></ul>').lossless).toBe(false);
    expect(htmlToBlocks('<p>ok</p>').lossless).toBe(true);
    expect(htmlToBlocks('').blocks).toEqual([]);
  });
});

describe('banner links and order', () => {
  it('allows shop paths and http(s) addresses only', () => {
    expect(isSafeHref('/collections/bridal')).toBe(true);
    expect(isSafeHref('https://www.example.com/sale')).toBe(true);
    expect(isSafeHref('//evil.example')).toBe(false);
    expect(isSafeHref('javascript:alert(1)')).toBe(false);
    expect(isSafeHref('java\nscript:alert(1)')).toBe(false);
    expect(isSafeHref('collections/bridal')).toBe(false);
  });

  it('renumbers a group so equal sort orders still move', () => {
    const rows = [
      { id: 'a', sortOrder: 0 },
      { id: 'b', sortOrder: 0 },
      { id: 'c', sortOrder: 30 },
    ];
    expect(reorderChanges(rows, 2, -1)).toEqual([
      { id: 'a', sortOrder: 10 },
      { id: 'c', sortOrder: 20 },
      { id: 'b', sortOrder: 30 },
    ]);
    expect(reorderChanges(rows, 0, -1)).toEqual([]);
  });
});
