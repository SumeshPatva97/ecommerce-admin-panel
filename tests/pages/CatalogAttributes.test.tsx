import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { catalogApi, IDS, renderCatalog } from '../msw/catalogApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

describe('attribute list', () => {
  it('shows the flags and filters by variant axis', async () => {
    signedIn();
    catalogApi();
    const { user, location } = renderCatalog('/attributes');
    const table = await screen.findByRole('table', { name: 'Attributes' });
    const colour = within(table).getByRole('link', { name: 'Colour' }).closest('tr')!;
    expect(within(colour).getByText('Swatch (colour)')).toBeInTheDocument();
    expect(within(colour).getByText('Variant axis')).toBeInTheDocument();
    expect(within(colour).getByText('2')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Variant axis'), 'true');
    await waitFor(() =>
      expect(within(table).queryByRole('link', { name: 'Material' })).not.toBeInTheDocument(),
    );
    expect(location()).toBe('/attributes?isVariantAxis=true');
    expect(requests).toContain('/admin/attributes?isVariantAxis=true&limit=25&page=1');
  });
});

describe('attribute editor', () => {
  it('creates an attribute with its code', async () => {
    signedIn();
    catalogApi();
    const { user, location } = renderCatalog('/attributes/new');
    await user.type(await screen.findByLabelText(/^name/i), 'Metal');
    await user.type(screen.getByLabelText(/^code/i), 'sort');
    await user.click(screen.getByRole('button', { name: 'Create attribute' }));
    expect(await screen.findByText('This code is reserved.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/attributes')).toHaveLength(0);

    await user.clear(screen.getByLabelText(/^code/i));
    await user.type(screen.getByLabelText(/^code/i), 'metal');
    await user.selectOptions(screen.getByLabelText(/^shown as/i), 'DROPDOWN');
    await user.click(screen.getByRole('button', { name: 'Create attribute' }));
    expect(await screen.findByText('Attribute created. Now add its values.')).toBeInTheDocument();
    expect(location()).toMatch(/^\/attributes\/80000000-/);
    expect(callsTo('POST', '/admin/attributes')[0]?.body).toEqual({
      name: 'Metal',
      code: 'metal',
      displayType: 'DROPDOWN',
      isVariantAxis: false,
      isFilterable: true,
      isVisibleOnPdp: true,
      unit: null,
      status: 'ACTIVE',
    });
    expect(await screen.findByText('Code:')).toBeInTheDocument();
  });

  it('never sends the code on update and shows a refusal', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/attributes/${IDS.size}`);
    expect(await screen.findByText('· cannot be changed')).toBeInTheDocument();
    await user.click(screen.getByLabelText(/^variant axis/i));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByText(
        'This attribute is used as a variant axis and cannot stop being one.',
      ),
    ).toBeInTheDocument();
    const body = callsTo('PATCH', `/admin/attributes/${IDS.size}`)[0]?.body as object;
    expect(body).not.toHaveProperty('code');
    expect(body).toMatchObject({ isVariantAxis: false, unit: 'mm', sortOrder: 0 });
  });

  it('says why an attribute in use cannot be deleted', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/attributes/${IDS.material}`);
    await user.click(await screen.findByRole('button', { name: 'Delete attribute' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Material?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete attribute' }));
    expect(
      await within(dialog).findByText(
        'This attribute is in use and cannot be deleted. Deactivate it instead.',
      ),
    ).toBeInTheDocument();
  });
});

describe('attribute values', () => {
  it('lists swatch values and adds one with a colour', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/attributes/${IDS.colour}`);
    const card = await screen.findByRole('region', { name: 'Values' });
    const table = await within(card).findByRole('table', { name: 'Values of Colour' });
    expect(within(table).getByText('#C9A227')).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Add value' }));
    const form = within(card).getByRole('form', { name: 'New value' });
    await user.type(within(form).getByLabelText(/^value/i), 'Rose gold');
    await user.type(within(form).getByLabelText(/^colour/i), '#b76e79');
    await user.click(within(form).getByRole('button', { name: 'Add value' }));
    expect(await within(card).findByText('Rose gold added.')).toBeInTheDocument();
    expect(callsTo('POST', `/admin/attributes/${IDS.colour}/values`)[0]?.body).toEqual({
      value: 'Rose gold',
      hexColor: '#B76E79',
      swatchImageUrl: null,
      status: 'ACTIVE',
    });
    expect(await within(table).findByText('Rose gold')).toBeInTheDocument();
  });

  it('edits a value', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/attributes/${IDS.colour}`);
    const card = await screen.findByRole('region', { name: 'Values' });
    await user.click(await within(card).findByRole('button', { name: 'Edit Silver' }));
    const form = within(card).getByRole('form', { name: 'Edit Silver' });
    await user.click(within(form).getByLabelText('Active'));
    await user.click(within(form).getByRole('button', { name: 'Save value' }));
    expect(await within(card).findByText('Silver saved.')).toBeInTheDocument();
    expect(
      callsTo('PATCH', `/admin/attributes/${IDS.colour}/values/${IDS.silver}`)[0]?.body,
    ).toEqual({
      value: 'Silver',
      slug: 'silver',
      hexColor: '#C0C0C0',
      swatchImageUrl: null,
      sortOrder: 1,
      status: 'INACTIVE',
    });
  });

  it('deletes an unused value and explains a used one', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/attributes/${IDS.colour}`);
    const card = await screen.findByRole('region', { name: 'Values' });
    await user.click(await within(card).findByRole('button', { name: 'Delete Gold' }));
    let dialog = await screen.findByRole('dialog', { name: 'Delete the value Gold?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete value' }));
    expect(
      await within(dialog).findByText(
        'This value is in use and cannot be deleted. Deactivate it instead.',
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await user.click(within(card).getByRole('button', { name: 'Delete Silver' }));
    dialog = await screen.findByRole('dialog', { name: 'Delete the value Silver?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete value' }));
    expect(await within(card).findByText('Silver deleted.')).toBeInTheDocument();
    await waitFor(() =>
      expect(within(card).queryByRole('button', { name: 'Edit Silver' })).not.toBeInTheDocument(),
    );
  });

  it('offers no colour for a non-swatch attribute', async () => {
    signedIn();
    catalogApi();
    const { user } = renderCatalog(`/attributes/${IDS.size}`);
    const card = await screen.findByRole('region', { name: 'Values' });
    expect(await within(card).findByText('No values yet.')).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Add value' }));
    const form = within(card).getByRole('form', { name: 'New value' });
    expect(within(form).queryByLabelText(/^colour/i)).not.toBeInTheDocument();
    await user.type(within(form).getByLabelText(/^value/i), '12');
    await user.click(within(form).getByRole('button', { name: 'Add value' }));
    expect(await within(card).findByText('12 added.')).toBeInTheDocument();
    expect(callsTo('POST', `/admin/attributes/${IDS.size}/values`)[0]?.body).toEqual({
      value: '12',
      status: 'ACTIVE',
    });
  });

  it('offers no changes to staff who may only look', async () => {
    signedIn(catalogManager, ['attributes.view']);
    catalogApi();
    renderCatalog(`/attributes/${IDS.colour}`);
    const card = await screen.findByRole('region', { name: 'Values' });
    await within(card).findByRole('table', { name: 'Values of Colour' });
    expect(within(card).queryByRole('button', { name: 'Add value' })).not.toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: /^edit/i })).not.toBeInTheDocument();
    expect(screen.getByText('You can see this attribute but not change it.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New attribute' })).not.toBeInTheDocument();
  });
});
