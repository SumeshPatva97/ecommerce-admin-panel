import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { catalogApi, IDS, renderCatalog } from '../msw/catalogApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

describe('brands', () => {
  it('lists brands and keeps the search in the address', async () => {
    signedIn();
    catalogApi();
    const { user, location } = renderCatalog('/brands');
    const table = await screen.findByRole('table', { name: 'Brands' });
    expect(within(table).getByRole('link', { name: 'Aurum' })).toHaveAttribute(
      'href',
      `/brands/${IDS.aurum}`,
    );
    expect(within(table).getByText('Featured')).toBeInTheDocument();
    expect(within(table).queryByText('Old brand')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Search'), 'zzz');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('No brands match these filters')).toBeInTheDocument();
    expect(location()).toBe('/brands?q=zzz');
    expect(requests).toContain('/admin/brands?limit=25&page=1&q=zzz');
  });

  it('creates a brand with a logo', async () => {
    signedIn();
    catalogApi();
    const { user, location } = renderCatalog('/brands/new');
    await user.type(await screen.findByLabelText(/^name/i), 'Kalaa');
    await user.type(screen.getByLabelText(/^logo address/i), 'https://cdn.example.com/k.png');
    await user.click(screen.getByLabelText('Featured brand'));
    await user.click(screen.getByRole('button', { name: 'Create brand' }));
    expect(await screen.findByText('Enter the Cloudinary public id too.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/brands')).toHaveLength(0);

    await user.type(screen.getByLabelText(/^logo public id/i), 'shop/brands/kalaa');
    await user.click(screen.getByRole('button', { name: 'Create brand' }));
    expect(await screen.findByText('Brand created.')).toBeInTheDocument();
    expect(location()).toMatch(/^\/brands\/90000000-/);
    expect(callsTo('POST', '/admin/brands')[0]?.body).toEqual({
      name: 'Kalaa',
      description: null,
      logo: { url: 'https://cdn.example.com/k.png', publicId: 'shop/brands/kalaa' },
      isFeatured: true,
      status: 'ACTIVE',
      seo: { title: null, description: null },
    });
    expect(await screen.findByRole('img', { name: 'Logo preview' })).toHaveAttribute(
      'src',
      'https://cdn.example.com/k.png',
    );
  });

  it('says plainly when image upload is not set up on the server', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/brands/${IDS.aurum}`);
    const file = new File(['png'], 'logo.png', { type: 'image/png' });
    await user.upload(await screen.findByLabelText('Upload logo'), file);
    expect(
      await screen.findByText(/image upload is not set up on the server yet/i),
    ).toBeInTheDocument();
    expect(callsTo('POST', '/admin/media/upload-signature')[0]?.body).toEqual({
      purpose: 'BRAND_LOGO',
      fileName: 'logo.png',
    });
  });

  it('says why a brand in use cannot be deleted', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/brands/${IDS.aurum}`);
    await user.click(await screen.findByRole('button', { name: 'Delete brand' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Aurum?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete brand' }));
    expect(
      await within(dialog).findByText(
        'This brand is used by active products and cannot be deleted.',
      ),
    ).toBeInTheDocument();
  });

  it('restores a deleted brand', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/brands/${IDS.oldBrand}`);
    await user.click(await screen.findByRole('button', { name: 'Restore brand' }));
    expect(await screen.findByText('Brand restored.')).toBeInTheDocument();
    expect(callsTo('POST', `/admin/brands/${IDS.oldBrand}/restore`)).toHaveLength(1);
  });

  it('is read-only without the update permission and offers no upload', async () => {
    signedIn(catalogManager, ['brands.view']);
    catalogApi();
    renderCatalog(`/brands/${IDS.aurum}`);
    expect(
      await screen.findByText('You can see this brand but not change it.'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Upload logo')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });
});

describe('collections', () => {
  it('lists collections with their visibility', async () => {
    signedIn();
    catalogApi();
    renderCatalog('/collections');
    const table = await screen.findByRole('table', { name: 'Collections' });
    const row = within(table).getByRole('link', { name: 'The Bridal Edit' }).closest('tr');
    expect(row).not.toBeNull();
    expect(within(row!).getByText('Always')).toBeInTheDocument();
    expect(within(row!).getByText('Featured')).toBeInTheDocument();
  });

  it('checks the visibility window before asking the API', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog('/collections/new');
    await user.type(await screen.findByLabelText(/^name/i), 'Festive');
    await user.type(screen.getByLabelText(/^visible from/i), '2027-01-10T10:00');
    await user.type(screen.getByLabelText(/^visible until/i), '2027-01-01T10:00');
    await user.click(screen.getByRole('button', { name: 'Create collection' }));
    expect(await screen.findByText('Must be after the start.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/collections')).toHaveLength(0);
  });

  it('creates a collection with a visibility window', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog('/collections/new');
    await user.type(await screen.findByLabelText(/^name/i), 'Festive');
    await user.type(screen.getByLabelText(/^visible from/i), '2027-01-01T10:00');
    await user.click(screen.getByRole('button', { name: 'Create collection' }));
    expect(
      await screen.findByText('Collection created. Now add its products.'),
    ).toBeInTheDocument();
    const body = callsTo('POST', '/admin/collections')[0]?.body as Record<string, unknown>;
    expect(body).toMatchObject({ name: 'Festive', endsAt: null, isFeatured: false });
    expect(body.startsAt).toBe(new Date('2027-01-01T10:00').toISOString());
  });

  it('adds, orders and removes products, then saves the list', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/collections/${IDS.bridalEdit}`);
    const card = await screen.findByRole('region', { name: 'Products' });
    const list = within(card).getByRole('list', { name: 'Products in this collection' });
    await within(list).findByText('Kundan jhumkas');
    expect(within(card).getByRole('button', { name: 'Save products' })).toBeDisabled();

    await user.type(within(card).getByLabelText('Find products to add'), 'temple');
    await user.click(within(card).getByRole('button', { name: 'Find' }));
    await user.click(await within(card).findByRole('button', { name: 'Add Temple necklace' }));
    await user.click(within(card).getByRole('button', { name: 'Move Temple necklace up' }));
    await user.click(within(card).getByRole('button', { name: 'Remove Kundan jhumkas' }));
    expect(within(card).getByText('Unsaved changes')).toBeInTheDocument();
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([expect.stringContaining('Temple necklace'), expect.stringContaining('Pearl studs')]);

    await user.click(within(card).getByRole('button', { name: 'Save products' }));
    expect(await within(card).findByText('Products saved (2).')).toBeInTheDocument();
    expect(callsTo('PUT', `/admin/collections/${IDS.bridalEdit}/products`)[0]?.body).toEqual({
      productIds: [IDS.temple, IDS.pearl],
      sortMode: 'MANUAL',
    });
    await waitFor(() => expect(within(card).queryByText('Unsaved changes')).toBeNull());
  });

  it('explains the product list to staff who cannot view products', async () => {
    signedIn(catalogManager, ['collections.view', 'collections.update']);
    catalogApi();
    renderCatalog(`/collections/${IDS.bridalEdit}`);
    const card = await screen.findByRole('region', { name: 'Products' });
    expect(
      within(card).getByText(/2 products. You need permission to view products/),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/products'))).toBe(false);
  });

  it('says why a collection with products cannot be deleted', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/collections/${IDS.bridalEdit}`);
    await user.click(await screen.findByRole('button', { name: 'Delete collection' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete The Bridal Edit?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete collection' }));
    expect(
      await within(dialog).findByText(/This collection contains active products/),
    ).toBeInTheDocument();
  });
});
