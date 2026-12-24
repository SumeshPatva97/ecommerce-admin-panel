import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CMS_IDS, cmsApi, renderCms } from '../msw/cmsApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

const block = (n: number) => screen.getByRole('group', { name: `Block ${n}` });

describe('CMS pages list', () => {
  it('lists pages and searches by title or slug', async () => {
    signedIn();
    cmsApi();
    const { user, location } = renderCms('/cms/pages');
    const table = await screen.findByRole('table', { name: 'Pages' });
    const about = within(table).getByRole('link', { name: 'About us' }).closest('tr')!;
    expect(within(about).getByText('/pages/about-us')).toBeInTheDocument();
    expect(within(about).getByText('Published')).toBeInTheDocument();
    const terms = within(table).getByRole('link', { name: 'Terms and conditions' }).closest('tr')!;
    expect(within(terms).getByText('Draft')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search'), 'terms');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(location()).toBe('/cms/pages?q=terms'));
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'About us' })).not.toBeInTheDocument(),
    );
    expect(requests).toContain('/admin/cms/pages?limit=25&page=1&q=terms');
  });
});

describe('CMS page editor', () => {
  it('builds a page from blocks and publishes it', async () => {
    signedIn();
    cmsApi();
    const { user, location } = renderCms('/cms/pages/new');
    await user.type(await screen.findByLabelText(/^title/i), 'Size guide');
    await user.type(screen.getByLabelText(/^slug/i), 'size-guide');

    await user.selectOptions(within(block(1)).getByLabelText('Type'), 'h2');
    await user.click(within(block(1)).getByLabelText('Heading text'));
    await user.paste('Ring sizes');

    await user.click(screen.getByRole('button', { name: 'Add block' }));
    await user.click(within(block(2)).getByLabelText('Paragraph text'));
    await user.paste('Measure **twice**. See [care](/pages/jewellery-care) <script>x</script>');

    await user.selectOptions(screen.getByLabelText('New block'), 'ul');
    await user.click(screen.getByRole('button', { name: 'Add block' }));
    await user.click(within(block(3)).getByLabelText('Items, one per line'));
    await user.paste('Small\nLarge');

    await user.click(screen.getByLabelText('Publish now'));
    await user.click(screen.getByRole('button', { name: 'Create page' }));
    expect(await screen.findByText('Page published.')).toBeInTheDocument();
    expect(location()).toMatch(/^\/cms\/pages\/79100000-/);
    expect(callsTo('POST', '/admin/cms/pages')[0]?.body).toEqual({
      title: 'Size guide',
      slug: 'size-guide',
      pageType: 'GENERIC',
      bodyHtml: [
        '<h2>Ring sizes</h2>',
        '<p>Measure <strong>twice</strong>. See <a href="/pages/jewellery-care">care</a> &lt;script&gt;x&lt;/script&gt;</p>',
        '<ul><li>Small</li><li>Large</li></ul>',
      ].join('\n'),
      seo: { title: null, description: null },
      status: 'PUBLISHED',
    });
  });

  it('opens a page as blocks, reorders them and saves without changing the status', async () => {
    signedIn();
    cmsApi();
    const { user } = renderCms(`/cms/pages/${CMS_IDS.about}`);
    await screen.findByRole('group', { name: 'Block 1' });
    expect(within(block(1)).getByLabelText('Heading text')).toHaveValue('Our craft');
    expect(within(block(2)).getByLabelText('Paragraph text')).toHaveValue(
      'Made by **hand** in [Jaipur](/pages/jaipur).',
    );
    expect(screen.getByText(/version 3/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Move block 2 up' }));
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument();
    const body = callsTo('PATCH', `/admin/cms/pages/${CMS_IDS.about}`)[0]?.body as Record<
      string,
      unknown
    >;
    expect(body.bodyHtml).toBe(
      '<p>Made by <strong>hand</strong> in <a href="/pages/jaipur">Jaipur</a>.</p>\n<h2>Our craft</h2>',
    );
    expect(body).not.toHaveProperty('status');
    expect(screen.getByText(/version 4/)).toBeInTheDocument();
  });

  it('unpublishes and publishes a page', async () => {
    signedIn();
    cmsApi();
    const { user } = renderCms(`/cms/pages/${CMS_IDS.about}`);
    await user.click(await screen.findByRole('button', { name: 'Unpublish' }));
    expect(await screen.findByText('Page unpublished. It is a draft now.')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Page published.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/cms/pages/${CMS_IDS.about}`).map((c) => c.body)).toEqual([
      { status: 'DRAFT' },
      { status: 'PUBLISHED' },
    ]);
  });

  it('opens HTML the blocks cannot keep as HTML and previews it safely', async () => {
    signedIn();
    cmsApi();
    const { user } = renderCms(`/cms/pages/${CMS_IDS.terms}`);
    expect(
      await screen.findByText(/This content has parts the block editor cannot keep/),
    ).toBeInTheDocument();
    const source = screen.getByLabelText('Page text HTML');
    expect(source).toHaveValue(
      '<p>Sizes:</p><table><tbody><tr><td>S</td><td>M</td></tr></tbody></table>',
    );
    await user.click(screen.getByRole('button', { name: 'Blocks' }));
    expect(screen.getByText(/Stay in the HTML view to keep them/)).toBeInTheDocument();
    expect(screen.getByLabelText('Page text HTML')).toBeInTheDocument();

    await user.clear(source);
    await user.click(source);
    await user.paste(
      '<p>Hi <a href="javascript:alert(3)">there</a></p><script>alert(1)</script>' +
        '<img src="https://evil.example/x.png" onerror="alert(2)"><table><tr><td>Cell</td></tr></table>',
    );
    await user.click(screen.getByRole('button', { name: 'Show preview' }));
    const preview = screen.getByRole('region', { name: 'Page text preview' });
    expect(preview).toHaveTextContent('Hi there');
    expect(within(preview).getByRole('cell', { name: 'Cell' })).toBeInTheDocument();
    expect(preview.querySelector('script, img, a, [onerror]')).toBeNull();
    expect(document.querySelector('script[src], img[src^="https://evil"]')).toBeNull();
  });

  it('puts a taken slug on the slug field', async () => {
    signedIn();
    cmsApi();
    const { user } = renderCms('/cms/pages/new');
    await user.type(await screen.findByLabelText(/^title/i), 'About');
    await user.type(screen.getByLabelText(/^slug/i), 'about-us');
    await user.click(screen.getByRole('button', { name: 'Create page' }));
    expect(await screen.findByText('A page with slug "about-us" exists.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^slug/i)).toHaveAttribute('aria-invalid', 'true');
  });

  it('deletes a page and says the slug stays taken', async () => {
    signedIn();
    cmsApi();
    const { user, location } = renderCms(`/cms/pages/${CMS_IDS.about}`);
    await user.click(await screen.findByRole('button', { name: 'Delete page' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete About us?' });
    expect(within(dialog).getByText(/The address \/pages\/about-us stays taken/)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Delete page' }));
    await waitFor(() => expect(location()).toBe('/cms/pages'));
    const table = await screen.findByRole('table', { name: 'Pages' });
    await waitFor(() =>
      expect(within(table).queryByRole('link', { name: 'About us' })).not.toBeInTheDocument(),
    );
  });

  it('is read-only with only the view permission', async () => {
    signedIn(catalogManager, ['cms.view']);
    cmsApi();
    renderCms(`/cms/pages/${CMS_IDS.about}`);
    expect(await screen.findByText('You can see this page but not change it.')).toBeInTheDocument();
    expect(within(block(1)).getByLabelText('Heading text')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Add block' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Unpublish' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete page' })).not.toBeInTheDocument();
  });
});
