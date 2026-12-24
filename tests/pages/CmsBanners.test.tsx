import { screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { CMS_IDS, cmsApi, IMG, renderCms, requireCmsReauthOnce } from '../msw/cmsApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

async function confirmPassword(user: UserEvent) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

describe('banners list', () => {
  it('lists banners with their state and keeps the filters in the address', async () => {
    signedIn();
    cmsApi();
    const { user, location } = renderCms('/banners');
    const table = await screen.findByRole('table', { name: 'Banners' });
    const bridal = within(table).getByRole('link', { name: 'Bridal edit' });
    expect(bridal).toHaveAttribute('href', `/banners/${CMS_IDS.bridal}`);
    expect(within(bridal.closest('tr')!).getByText('Live')).toBeInTheDocument();
    const festive = within(table).getByRole('link', { name: 'Festive sale' }).closest('tr')!;
    expect(within(festive).getByText('Scheduled')).toBeInTheDocument();
    // A banner without a title is named by its alt text.
    expect(within(table).getByRole('link', { name: 'Gold bangles on silk' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Homepage blocks' })).toHaveAttribute(
      'href',
      '/cms/blocks',
    );

    await user.selectOptions(screen.getByLabelText('Placement'), 'HOME_MID');
    await waitFor(() => expect(location()).toBe('/banners?placement=HOME_MID'));
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Bridal edit' })).not.toBeInTheDocument(),
    );
    expect(requests).toContain('/admin/banners?limit=25&page=1&placement=HOME_MID');
  });

  it('activates a banner from the list', async () => {
    signedIn();
    cmsApi();
    const { user } = renderCms('/banners');
    await user.click(await screen.findByRole('button', { name: 'Activate Gold bangles on silk' }));
    expect(await screen.findByText('Gold bangles on silk is now active.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/banners/${CMS_IDS.mid}`)[0]?.body).toEqual({
      status: 'ACTIVE',
    });
    expect(
      await screen.findByRole('button', { name: 'Deactivate Gold bangles on silk' }),
    ).toBeInTheDocument();
  });

  it('changes the order inside one placement with Up and Down', async () => {
    signedIn();
    cmsApi();
    const { user } = renderCms('/banners');
    await screen.findByRole('table', { name: 'Banners' });
    expect(
      screen.getByText('To change the order, choose one placement and no state.'),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Move/ })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Placement'), 'HOME_HERO');
    const down = await screen.findByRole('button', { name: 'Move Festive sale down' });
    expect(screen.getByRole('button', { name: 'Move Festive sale up' })).toBeDisabled();
    await user.click(down);
    expect(await screen.findByText('Moved Festive sale down.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/banners/${CMS_IDS.bridal}`)[0]?.body).toEqual({
      sortOrder: 10,
    });
    expect(callsTo('PATCH', `/admin/banners/${CMS_IDS.festive}`)[0]?.body).toEqual({
      sortOrder: 20,
    });
    const table = screen.getByRole('table', { name: 'Banners' });
    await waitFor(() =>
      expect(
        within(table)
          .getAllByRole('link')
          .map((link) => link.textContent),
      ).toEqual(['Bridal edit', 'Festive sale']),
    );
  });
});

describe('banner form', () => {
  it('checks image and link before asking the API, then creates the banner', async () => {
    signedIn();
    cmsApi();
    const { user, location } = renderCms('/banners/new');
    await user.selectOptions(await screen.findByLabelText(/^placement/i), 'CATEGORY_TOP');
    await user.type(screen.getByLabelText(/^title/i), 'Earring week');
    await user.type(screen.getByLabelText(/^link/i), 'javascript:alert(1)');
    await user.type(screen.getByLabelText(/^desktop image/i), 'https://cdn.example.com/a.jpg');
    await user.click(screen.getByRole('button', { name: 'Create banner' }));
    expect(
      await screen.findByText(
        'Use a site path such as /collections/bridal or an https:// address.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Use an https image address on res.cloudinary.com.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Enter the alt text.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/banners')).toHaveLength(0);

    await user.clear(screen.getByLabelText(/^link/i));
    await user.type(screen.getByLabelText(/^link/i), '/categories/earrings');
    await user.clear(screen.getByLabelText(/^desktop image/i));
    await user.type(screen.getByLabelText(/^desktop image/i), IMG);
    await user.type(screen.getByLabelText(/^alt text/i), 'Gold earrings');
    await user.selectOptions(await screen.findByLabelText(/^category/i), 'Earrings');
    await user.type(screen.getByLabelText(/^starts/i), '2027-01-10T10:00');
    await user.type(screen.getByLabelText(/^ends/i), '2027-01-01T10:00');
    await user.click(screen.getByRole('button', { name: 'Create banner' }));
    expect(await screen.findByText('Must be after the start.')).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/^ends/i));
    await user.click(screen.getByRole('button', { name: 'Create banner' }));
    expect(await screen.findByText('Banner created.')).toBeInTheDocument();
    expect(location()).toMatch(/^\/banners\/79000000-/);
    expect(callsTo('POST', '/admin/banners')).toHaveLength(1);
    expect(callsTo('POST', '/admin/banners')[0]?.body).toEqual({
      placement: 'CATEGORY_TOP',
      title: 'Earring week',
      desktopImageUrl: IMG,
      mobileImageUrl: null,
      altText: 'Gold earrings',
      ctaHref: '/categories/earrings',
      categoryId: CMS_IDS.earrings,
      startsAt: new Date('2027-01-10T10:00').toISOString(),
      endsAt: null,
      sortOrder: 0,
      status: 'ACTIVE',
    });
    expect(screen.getByRole('img', { name: 'Desktop image preview' })).toHaveAttribute('src', IMG);
  });

  it('shows the API refusal of a link outside the shop on the link field', async () => {
    signedIn();
    cmsApi();
    const { user } = renderCms(`/banners/${CMS_IDS.bridal}`);
    const link = await screen.findByLabelText(/^link/i);
    await user.clear(link);
    await user.type(link, 'https://other.example.org/sale');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByText(
        'Use a site path such as /collections/bridal or an https link to the storefront.',
      ),
    ).toBeInTheDocument();
    expect(link).toHaveAttribute('aria-invalid', 'true');
  });

  it('says plainly when image upload is not set up on the server', async () => {
    signedIn();
    cmsApi();
    const { user } = renderCms(`/banners/${CMS_IDS.bridal}`);
    const file = new File(['png'], 'hero.png', { type: 'image/png' });
    await user.upload(await screen.findByLabelText('Upload desktop image'), file);
    expect(
      await screen.findByText(/image upload is not set up on the server yet/i),
    ).toBeInTheDocument();
    expect(callsTo('POST', '/admin/media/upload-signature')[0]?.body).toEqual({
      purpose: 'BANNER',
      fileName: 'hero.png',
    });
  });

  it('deletes a banner after the password is confirmed', async () => {
    signedIn();
    cmsApi();
    requireCmsReauthOnce();
    const { user, location } = renderCms(`/banners/${CMS_IDS.festive}`);
    await user.click(await screen.findByRole('button', { name: 'Delete banner' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Festive sale?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete banner' }));
    await confirmPassword(user);
    await waitFor(() => expect(location()).toBe('/banners'));
    expect(callsTo('DELETE', `/admin/banners/${CMS_IDS.festive}`)).toHaveLength(2);
    const table = await screen.findByRole('table', { name: 'Banners' });
    await waitFor(() =>
      expect(within(table).queryByRole('link', { name: 'Festive sale' })).not.toBeInTheDocument(),
    );
  });

  it('is read-only without the update permission', async () => {
    signedIn(catalogManager, ['banners.view']);
    cmsApi();
    renderCms(`/banners/${CMS_IDS.bridal}`);
    expect(
      await screen.findByText('You can see this banner but not change it.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Deactivate' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete banner' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Upload desktop image')).not.toBeInTheDocument();
    // Homepage blocks and pages need cms.view: no tabs for this staff member.
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
  });

  it('refuses the new-banner page without the create permission', async () => {
    signedIn(catalogManager, ['banners.view', 'banners.update']);
    cmsApi();
    renderCms('/banners');
    await screen.findByRole('table', { name: 'Banners' });
    expect(screen.queryByRole('link', { name: 'New banner' })).not.toBeInTheDocument();
  });
});
