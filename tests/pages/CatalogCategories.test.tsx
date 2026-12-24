import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { catalogApi, IDS, renderCatalog, requireCatalogReauthOnce } from '../msw/catalogApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

type User = ReturnType<typeof renderCatalog>['user'];

async function confirmPassword(user: User) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

const tree = () => screen.findByRole('region', { name: 'Category tree' });
const linkNames = (container: HTMLElement) =>
  within(container)
    .getAllByRole('link')
    .map((link) => link.textContent)
    .filter((text) => text !== 'Add sub-category');

describe('category tree', () => {
  it('shows the live tree with rolled-up product counts and the catalog tabs', async () => {
    signedIn();
    catalogApi();
    renderCatalog('/categories');
    const region = await tree();
    expect(linkNames(region)).toEqual([
      'Earrings',
      'Jhumkas',
      'Bridal jhumkas',
      'Studs',
      'Necklaces',
    ]);
    expect(within(region).getByText('6 products')).toBeInTheDocument();
    expect(within(region).getByText('Not in menu')).toBeInTheDocument();
    expect(within(region).queryByText('Old rings')).not.toBeInTheDocument();
    // Level 3 cannot hold sub-categories.
    expect(
      within(region).queryByRole('link', { name: 'Add a sub-category to Bridal jhumkas' }),
    ).not.toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: 'Sections' });
    expect(within(tabs).getByRole('link', { name: 'Brands' })).toHaveAttribute('href', '/brands');
    expect(within(tabs).getByRole('link', { name: 'Collections' })).toHaveAttribute(
      'href',
      '/collections',
    );
    expect(screen.getByText('This screen works best on a larger screen.')).toBeInTheDocument();
    expect(requests).toContain('/admin/categories?view=tree');
  });

  it('moves a category among its siblings', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog('/categories');
    const region = await tree();
    expect(within(region).getByRole('button', { name: 'Move Jhumkas up' })).toBeDisabled();
    await user.click(within(region).getByRole('button', { name: 'Move Studs up' }));
    expect(await within(region).findByText('Moved Studs up.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/categories/reorder')[0]?.body).toEqual({
      parentId: IDS.earrings,
      categoryIds: [IDS.studs, IDS.jhumkas],
    });
    await waitFor(() =>
      expect(linkNames(region)).toEqual([
        'Earrings',
        'Studs',
        'Jhumkas',
        'Bridal jhumkas',
        'Necklaces',
      ]),
    );
  });

  it('lists deleted categories flat and keeps the filter in the address', async () => {
    signedIn();
    catalogApi();
    const { user, location } = renderCatalog('/categories');
    await tree();
    await user.selectOptions(screen.getByLabelText('Status'), 'DELETED');
    const table = await screen.findByRole('table', { name: 'Categories' });
    expect(within(table).getByRole('link', { name: 'Old rings' })).toHaveAttribute(
      'href',
      `/categories/${IDS.oldRings}`,
    );
    expect(within(table).getByText('Deleted')).toBeInTheDocument();
    expect(location()).toBe('/categories?status=DELETED');
    expect(requests).toContain('/admin/categories?limit=25&page=1&status=DELETED&view=flat');
  });

  it('offers no changes to staff who may only look', async () => {
    signedIn(catalogManager, ['categories.view']);
    catalogApi();
    renderCatalog('/categories');
    const region = await tree();
    expect(within(region).queryByRole('button', { name: /move/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New category' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
  });
});

describe('category editor', () => {
  it('creates a sub-category under the chosen parent', async () => {
    signedIn();
    catalogApi();
    const { user, location } = renderCatalog(`/categories/new?parentId=${IDS.jhumkas}`);
    const parent = await screen.findByLabelText(/parent category/i);
    expect(parent).toHaveDisplayValue('Earrings › Jhumkas');
    await user.type(screen.getByLabelText(/^name/i), 'Chandbali');
    await user.click(screen.getByRole('button', { name: 'Create category' }));
    expect(await screen.findByText('Category created.')).toBeInTheDocument();
    expect(location()).toMatch(/^\/categories\/70000000-/);
    expect(callsTo('POST', '/admin/categories')[0]?.body).toEqual({
      name: 'Chandbali',
      parentId: IDS.jhumkas,
      description: null,
      image: null,
      bannerImage: null,
      status: 'ACTIVE',
      showInMenu: true,
      seo: { title: null, description: null },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Chandbali' })).toBeInTheDocument();
    expect(screen.getByText(/Earrings › Jhumkas › Chandbali · Level 3/)).toBeInTheDocument();
  });

  it('shows a duplicate name on the name field', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/categories/new?parentId=${IDS.earrings}`);
    await user.type(await screen.findByLabelText(/^name/i), 'Studs');
    await user.click(screen.getByRole('button', { name: 'Create category' }));
    expect(
      await screen.findByText('Category "Studs" already exists at this level.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toHaveAttribute('aria-invalid', 'true');
  });

  it('checks the form before asking the API', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog('/categories/new');
    await user.type(await screen.findByLabelText(/^name/i), 'A');
    await user.type(screen.getByLabelText(/^slug/i), 'Not A Slug');
    await user.type(screen.getByLabelText(/^image address/i), 'https://cdn.example.com/a.jpg');
    await user.click(screen.getByRole('button', { name: 'Create category' }));
    expect(await screen.findByText('At least 2 characters.')).toBeInTheDocument();
    expect(
      screen.getByText('Use lowercase letters, digits and single hyphens.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Enter the Cloudinary public id too.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/categories')).toHaveLength(0);
  });

  it('offers only parents that keep the tree three levels deep', async () => {
    signedIn();
    catalogApi();
    renderCatalog(`/categories/${IDS.jhumkas}`);
    const parent = await screen.findByLabelText(/parent category/i);
    const options = within(parent)
      .getAllByRole('option')
      .map((o) => o.textContent);
    // Not itself or its child; not Studs (Jhumkas has a level below it).
    expect(options).toEqual(['None (top level)', 'Earrings', 'Necklaces']);
    expect(parent).toHaveDisplayValue('Earrings');
  });

  it('saves changes', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/categories/${IDS.studs}`);
    const name = await screen.findByLabelText(/^name/i);
    await user.clear(name);
    await user.type(name, 'Stud earrings');
    await user.click(screen.getByLabelText('Show in the storefront menu'));
    await user.type(screen.getByLabelText(/^seo title/i), 'Studs online');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/categories/${IDS.studs}`)[0]?.body).toMatchObject({
      name: 'Stud earrings',
      slug: 'studs',
      parentId: IDS.earrings,
      sortOrder: 1,
      showInMenu: false,
      seo: { title: 'Studs online', description: null },
    });
  });

  it('says why a category with products cannot be deleted', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/categories/${IDS.studs}`);
    await user.click(await screen.findByRole('button', { name: 'Delete category' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Studs?' });
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Delete category' }));
    expect(
      await within(dialog).findByText('This category still contains products. Move them first.'),
    ).toBeInTheDocument();
  });

  it('deletes an empty category after the password is confirmed', async () => {
    signedIn();
    catalogApi();
    requireCatalogReauthOnce();
    const { user, location } = renderCatalog(`/categories/${IDS.necklaces}`);
    await user.click(await screen.findByRole('button', { name: 'Delete category' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Necklaces?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete category' }));
    await confirmPassword(user);
    await waitFor(() => expect(location()).toBe('/categories'));
    expect(callsTo('DELETE', `/admin/categories/${IDS.necklaces}`)).toHaveLength(2);
    const region = await tree();
    await waitFor(() =>
      expect(within(region).queryByRole('link', { name: 'Necklaces' })).not.toBeInTheDocument(),
    );
  });

  it('restores a deleted category', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/categories/${IDS.oldRings}`);
    expect(
      await screen.findByText('This category is deleted. Restore it to make changes.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Restore category' }));
    expect(await screen.findByText('Category restored.')).toBeInTheDocument();
    expect(callsTo('POST', `/admin/categories/${IDS.oldRings}/restore`)).toHaveLength(1);
    expect(await screen.findByRole('button', { name: 'Save changes' })).toBeInTheDocument();
  });

  it('is read-only without the update permission', async () => {
    signedIn(catalogManager, ['categories.view']);
    catalogApi();
    renderCatalog(`/categories/${IDS.studs}`);
    expect(
      await screen.findByText('You can see this category but not change it.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete category' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /upload/i })).not.toBeInTheDocument();
  });

  it('refuses the new-category page without the create permission', async () => {
    signedIn(catalogManager, ['categories.view']);
    catalogApi();
    renderCatalog('/categories/new');
    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this page' }),
    ).toBeInTheDocument();
  });
});

describe('category attributes', () => {
  it('shows inherited rules and saves the category’s own, with warnings', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/categories/${IDS.jhumkas}`);
    const card = await screen.findByRole('region', { name: 'Attributes' });
    expect(await within(card).findByText(/from Earrings, required/)).toBeInTheDocument();
    expect(within(card).getByText('No attributes are set on this category.')).toBeInTheDocument();

    const add = await within(card).findByLabelText(/add an attribute/i);
    await waitFor(() => expect(within(add).getAllByRole('option')).toHaveLength(4));
    await user.selectOptions(add, 'Size');
    await user.click(within(card).getByRole('button', { name: 'Add' }));
    await user.click(within(card).getByLabelText('Size: required'));
    await user.click(within(card).getByLabelText('Size: variant axis by default'));
    await user.click(within(card).getByRole('button', { name: 'Save attributes' }));

    expect(await within(card).findByText('Attributes saved.')).toBeInTheDocument();
    expect(
      within(card).getByText(
        'Existing products must set Size before their next publish or update.',
      ),
    ).toBeInTheDocument();
    expect(callsTo('PUT', `/admin/categories/${IDS.jhumkas}/attributes`)[0]?.body).toEqual({
      attributes: [
        {
          attributeId: IDS.size,
          isRequired: true,
          isVariantAxisDefault: true,
          inheritToChildren: true,
          sortOrder: 0,
        },
      ],
    });
    const table = within(card).getByRole('table', { name: 'Attributes of this category' });
    expect(within(table).getByText('Size')).toBeInTheDocument();
  });

  it('offers the variant axis choice only for variant axis attributes', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/categories/${IDS.necklaces}`);
    const card = await screen.findByRole('region', { name: 'Attributes' });
    const add = await within(card).findByLabelText(/add an attribute/i);
    await waitFor(() => expect(within(add).getAllByRole('option')).toHaveLength(4));
    await user.selectOptions(add, 'Material');
    await user.click(within(card).getByRole('button', { name: 'Add' }));
    expect(within(card).getByLabelText('Material: required')).toBeInTheDocument();
    expect(
      within(card).queryByLabelText('Material: variant axis by default'),
    ).not.toBeInTheDocument();
  });
});
