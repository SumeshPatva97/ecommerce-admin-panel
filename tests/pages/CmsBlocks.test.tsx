import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CMS_IDS, cmsApi, renderCms } from '../msw/cmsApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

describe('content blocks list', () => {
  it('lists blocks and hides one', async () => {
    signedIn();
    cmsApi();
    const { user } = renderCms('/cms/blocks');
    const table = await screen.findByRole('table', { name: 'Blocks' });
    const story = within(table).getByRole('link', { name: 'home.story' }).closest('tr')!;
    expect(within(story).getByText('Brand story')).toBeInTheDocument();
    expect(within(story).getByText('Active')).toBeInTheDocument();

    await user.click(within(story).getByRole('button', { name: 'Hide home.story' }));
    expect(await screen.findByText('home.story is hidden.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/cms/blocks/${CMS_IDS.story}`)[0]?.body).toEqual({
      status: 'INACTIVE',
    });
    expect(await within(story).findByText('Inactive')).toBeInTheDocument();
  });

  it('orders the blocks of one placement', async () => {
    signedIn();
    cmsApi();
    const { user, location } = renderCms('/cms/blocks');
    await screen.findByRole('table', { name: 'Blocks' });
    await user.type(screen.getByLabelText('Placement'), 'home');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(location()).toBe('/cms/blocks?placement=home'));
    await user.click(await screen.findByRole('button', { name: 'Move home.intro up' }));
    expect(await screen.findByText('Moved home.intro up.')).toBeInTheDocument();
    expect(requests).toContain('/admin/cms/blocks?limit=25&page=1&placement=home');
    expect(callsTo('PATCH', `/admin/cms/blocks/${CMS_IDS.intro}`)[0]?.body).toEqual({
      sortOrder: 10,
    });
    expect(callsTo('PATCH', `/admin/cms/blocks/${CMS_IDS.story}`)[0]?.body).toEqual({
      sortOrder: 20,
    });
  });

  it('offers no changes with only the view permission', async () => {
    signedIn(catalogManager, ['cms.view']);
    cmsApi();
    renderCms('/cms/blocks');
    await screen.findByRole('table', { name: 'Blocks' });
    expect(screen.queryByRole('button', { name: /^Hide/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New block' })).not.toBeInTheDocument();
  });
});

describe('content block editor', () => {
  it('creates a rich-text block from the block editor', async () => {
    signedIn();
    cmsApi();
    const { user, location } = renderCms('/cms/blocks/new');
    await user.type(await screen.findByLabelText(/^key/i), 'home.welcome');
    await user.type(screen.getByLabelText(/^heading/i), 'Hello');
    const first = screen.getByRole('group', { name: 'Block 1' });
    await user.click(within(first).getByLabelText('Paragraph text'));
    await user.paste('Hi *there*');
    await user.click(screen.getByRole('button', { name: 'Create block' }));
    expect(await screen.findByText('Block created.')).toBeInTheDocument();
    expect(location()).toMatch(/^\/cms\/blocks\/79200000-/);
    expect(callsTo('POST', '/admin/cms/blocks')[0]?.body).toEqual({
      key: 'home.welcome',
      type: 'RICH_TEXT',
      placement: 'home',
      content: { title: 'Hello', html: '<p>Hi <em>there</em></p>' },
      categoryId: null,
      sortOrder: 0,
      status: 'ACTIVE',
    });
  });

  it('keeps the other content keys of a rich-text block', async () => {
    signedIn();
    cmsApi();
    const { user } = renderCms(`/cms/blocks/${CMS_IDS.intro}`);
    const heading = await screen.findByLabelText(/^heading/i);
    expect(heading).toHaveValue('Welcome');
    await user.type(heading, ' back');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument();
    expect(
      (callsTo('PATCH', `/admin/cms/blocks/${CMS_IDS.intro}`)[0]?.body as { content: unknown })
        .content,
    ).toEqual({ title: 'Welcome back', html: '<p>Hello</p>', theme: 'light' });
  });

  it('checks the JSON content and shows the API refusal of a link', async () => {
    signedIn();
    cmsApi();
    const { user } = renderCms('/cms/blocks/new');
    await user.type(await screen.findByLabelText(/^key/i), 'home.story2');
    await user.selectOptions(
      within(screen.getByRole('region', { name: 'Details' })).getByLabelText(/^type/i),
      'BRAND_STORY',
    );
    const content = screen.getByLabelText('Content (JSON)');
    expect(content).toHaveValue('{\n  "title": ""\n}');

    await user.clear(content);
    await user.click(content);
    await user.paste('{ "title": ');
    await user.click(screen.getByRole('button', { name: 'Create block' }));
    expect(await screen.findByText('This is not valid JSON.')).toBeInTheDocument();

    await user.clear(content);
    await user.click(content);
    await user.paste('[1, 2]');
    await user.click(screen.getByRole('button', { name: 'Create block' }));
    expect(
      await screen.findByText('The content must be a JSON object: { … }.'),
    ).toBeInTheDocument();
    expect(callsTo('POST', '/admin/cms/blocks')).toHaveLength(0);

    await user.clear(content);
    await user.click(content);
    await user.paste('{ "title": "Story", "ctaUrl": "javascript:alert(1)" }');
    await user.click(screen.getByRole('button', { name: 'Create block' }));
    expect(
      await screen.findByText('Links must be site-relative paths or allow-listed https URLs.'),
    ).toBeInTheDocument();
    expect(callsTo('POST', '/admin/cms/blocks')[0]?.body).toMatchObject({
      type: 'BRAND_STORY',
      content: { title: 'Story', ctaUrl: 'javascript:alert(1)' },
    });
  });

  it('deletes a block after confirming', async () => {
    signedIn();
    cmsApi();
    const { user, location } = renderCms(`/cms/blocks/${CMS_IDS.story}`);
    await user.click(await screen.findByRole('button', { name: 'Delete block' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete home.story?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete block' }));
    await waitFor(() => expect(location()).toBe('/cms/blocks'));
    expect(callsTo('DELETE', `/admin/cms/blocks/${CMS_IDS.story}`)).toHaveLength(1);
  });
});
