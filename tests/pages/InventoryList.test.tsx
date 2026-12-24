import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { IDS, inventoryApi, renderInventory } from '../msw/inventoryApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn, STAFF_ID } from '../msw/session';

const row = (table: HTMLElement, sku: string) => {
  const cell = within(table).getByText(sku);
  const tr = cell.closest('tr');
  if (tr === null) throw new Error(`No row for ${sku}`);
  return within(tr);
};

describe('inventory list', () => {
  it('lists stock per variant and keeps filters in the address', async () => {
    signedIn();
    inventoryApi();
    const { user, location } = renderInventory('/inventory');
    const table = await screen.findByRole('table', { name: 'Stock levels' });
    expect(screen.getByText('4 variants')).toBeInTheDocument();
    expect(requests).toContain('/admin/inventory?limit=25&page=1');

    const meera = row(table, 'EAR-MEERA-GLD-M');
    expect(meera.getByText('Low')).toBeInTheDocument();
    expect(meera.getByText('5 (default)')).toBeInTheDocument();
    expect(meera.getByRole('link', { name: 'Meera Kundan Jhumka' })).toHaveAttribute(
      'href',
      `/inventory/${IDS.meeraM}/history?sku=EAR-MEERA-GLD-M`,
    );
    expect(row(table, 'RNG-TARA-SLV').getByText('Out of stock')).toBeInTheDocument();
    expect(row(table, 'NCK-TEMPLE').getByText('In stock')).toBeInTheDocument();
    expect(row(table, 'EAR-MEERA-GLD-S').getByText('10')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Stock'), 'out_of_stock');
    await waitFor(() => expect(location()).toBe('/inventory?stock=out_of_stock'));
    expect(await screen.findByText('1 variant')).toBeInTheDocument();
    expect(requests).toContain('/admin/inventory?limit=25&page=1&stock=out_of_stock');

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(location()).toBe('/inventory'));

    await user.type(screen.getByLabelText('Search'), 'temple');
    await user.selectOptions(screen.getByLabelText('Sort'), '-available');
    await waitFor(() => expect(location()).toBe('/inventory?sort=-available'));
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(location()).toBe('/inventory?sort=-available&q=temple'));
    expect(await screen.findByText('1 variant')).toBeInTheDocument();
    expect(requests).toContain('/admin/inventory?limit=25&page=1&q=temple&sort=-available');
  });

  it('shows low stock on its own tab', async () => {
    signedIn();
    inventoryApi();
    const { user, location } = renderInventory('/inventory/low-stock');
    const table = await screen.findByRole('table', { name: 'Low stock variants' });
    expect(requests).toContain('/admin/inventory?limit=25&lowStock=true&page=1');
    expect(within(table).getByText('EAR-MEERA-GLD-M')).toBeInTheDocument();
    expect(within(table).getByText('RNG-TARA-SLV')).toBeInTheDocument();
    expect(within(table).queryByText('NCK-TEMPLE')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Stock')).not.toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: 'Inventory views' });
    expect(within(tabs).getByRole('link', { name: 'Low stock' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(tabs).getByRole('link', { name: 'All stock' })).not.toHaveAttribute(
      'aria-current',
    );
    await user.click(within(tabs).getByRole('link', { name: 'All stock' }));
    await waitFor(() => expect(location()).toBe('/inventory'));
  });

  it('finds a variant from a scanned code', async () => {
    signedIn();
    inventoryApi();
    const { user } = renderInventory('/inventory');
    const field = await screen.findByLabelText(/^scan or enter sku/i);
    await user.type(field, 'nope-123{Enter}');
    expect(
      await screen.findByText('No variant has the SKU or barcode NOPE-123.'),
    ).toBeInTheDocument();
    expect(field).toHaveAccessibleDescription(/No variant has the SKU or barcode NOPE-123/);
    expect(field).toHaveAttribute('aria-invalid', 'true');

    await user.clear(field);
    await user.type(field, ' ear-meera-gld-m {Enter}');
    const card = await screen.findByRole('region', { name: 'Found EAR-MEERA-GLD-M' });
    expect(requests).toContain('/admin/inventory/lookup?sku=EAR-MEERA-GLD-M');
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    expect(within(card).getByText('Meera Kundan Jhumka · Gold / Medium')).toBeInTheDocument();
    expect(within(card).getByText(/Order shipped|Stock out/)).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Record movement' })).toHaveAttribute(
      'href',
      '/inventory/movements/new?sku=EAR-MEERA-GLD-M',
    );
    expect(within(card).getByRole('link', { name: 'Print labels' })).toHaveAttribute(
      'href',
      '/barcodes?sku=EAR-MEERA-GLD-M',
    );
  });

  it('changes a low-stock level and goes back to the default', async () => {
    signedIn();
    inventoryApi();
    const { user } = renderInventory('/inventory');
    const table = await screen.findByRole('table', { name: 'Stock levels' });
    await user.click(
      within(table).getByRole('button', { name: 'Change low-stock level for EAR-MEERA-GLD-M' }),
    );
    let dialog = await screen.findByRole('dialog', { name: 'Low-stock level for EAR-MEERA-GLD-M' });
    const useDefault = within(dialog).getByLabelText('Use the store default (now 5)');
    expect(useDefault).toBeChecked();
    expect(useDefault).toHaveFocus();
    await user.click(useDefault);
    const level = within(dialog).getByLabelText(/^low-stock level/i);
    await user.clear(level);
    await user.type(level, 'abc');
    await user.click(within(dialog).getByRole('button', { name: 'Save level' }));
    expect(
      await within(dialog).findByText('Enter a whole number from 0 to 10000.'),
    ).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/inventory/${IDS.meeraM}`)).toHaveLength(0);

    await user.clear(level);
    await user.type(level, '2');
    await user.click(within(dialog).getByRole('button', { name: 'Save level' }));
    expect(
      await screen.findByText('Low-stock level of EAR-MEERA-GLD-M is now 2.'),
    ).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/inventory/${IDS.meeraM}`)[0]?.body).toEqual({
      lowStockThreshold: 2,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(row(table, 'EAR-MEERA-GLD-M').queryByText('5 (default)')).not.toBeInTheDocument(),
    );

    await user.click(
      within(table).getByRole('button', { name: 'Change low-stock level for EAR-MEERA-GLD-S' }),
    );
    dialog = await screen.findByRole('dialog', { name: 'Low-stock level for EAR-MEERA-GLD-S' });
    await user.click(within(dialog).getByLabelText('Use the store default'));
    await user.click(within(dialog).getByRole('button', { name: 'Save level' }));
    expect(
      await screen.findByText('EAR-MEERA-GLD-S now uses the store default (5).'),
    ).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/inventory/${IDS.meeraS}`)[0]?.body).toEqual({
      lowStockThreshold: null,
    });
  });

  it('starts a movement for the selected variants', async () => {
    signedIn();
    inventoryApi();
    const { user, location } = renderInventory('/inventory');
    await screen.findByRole('table', { name: 'Stock levels' });
    await user.click(screen.getByLabelText('Select EAR-MEERA-GLD-M'));
    await user.click(screen.getByLabelText('Select RNG-TARA-SLV'));
    expect(screen.getByText('2 selected')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Record movement for selected' }));
    await waitFor(() =>
      expect(location()).toBe('/inventory/movements/new?sku=EAR-MEERA-GLD-M%2CRNG-TARA-SLV'),
    );
    expect(await screen.findByRole('table', { name: 'Movement items' })).toBeInTheDocument();
  });

  it('shows only what a viewer may do', async () => {
    signedIn(catalogManager, ['inventory.view']);
    inventoryApi();
    renderInventory('/inventory');
    const table = await screen.findByRole('table', { name: 'Stock levels' });
    expect(screen.queryByRole('link', { name: 'Record movement' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Barcodes & labels' })).not.toBeInTheDocument();
    expect(within(table).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(
      within(table).queryByRole('button', { name: /change low-stock level/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Category')).not.toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/categories'))).toBe(false);
  });

  it('refuses the page without inventory access', async () => {
    signedIn(catalogManager, ['barcodes.view']);
    inventoryApi();
    renderInventory('/inventory/movements/new');
    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this page' }),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/inventory'))).toBe(false);
  });
});

describe('inventory history', () => {
  it('shows the ledger of a variant with filters', async () => {
    signedIn();
    inventoryApi();
    const { user, location } = renderInventory(
      `/inventory/${IDS.meeraM}/history?sku=EAR-MEERA-GLD-M`,
    );
    expect(
      await screen.findByRole('heading', { name: 'Meera Kundan Jhumka · Gold / Medium' }),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Stock history' });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(requests).toContain(`/admin/inventory/${IDS.meeraM}/transactions?limit=25&page=1`);
    expect(within(table).getByText('Order ORD-261219-00042')).toBeInTheDocument();
    expect(within(table).getByText('GRN-2611-014')).toBeInTheDocument();
    expect(within(table).getByText('−2')).toBeInTheDocument();
    expect(within(table).getByText('System')).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: 'Barcode EAR-MEERA-GLD-M' })).toHaveAttribute(
      'src',
      expect.stringMatching(/^data:image\/svg\+xml/),
    );

    await user.selectOptions(screen.getByLabelText('Type'), 'STOCK_IN');
    await waitFor(() => expect(location()).toContain('type=STOCK_IN'));
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(2));
    expect(requests).toContain(
      `/admin/inventory/${IDS.meeraM}/transactions?limit=25&page=1&type=STOCK_IN`,
    );

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await user.selectOptions(screen.getByLabelText('Changed by'), 'me');
    await waitFor(() => expect(location()).toContain(`actorId=${STAFF_ID}`));
    expect(await screen.findByText('1 changes · history cannot be edited')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await user.click(await screen.findByRole('link', { name: 'Only changes by Ravi Kulkarni' }));
    await waitFor(() => expect(location()).toContain(`actorId=${IDS.otherStaff}`));
    expect(screen.getByLabelText('Changed by')).toHaveValue('other');
  });

  it('works without the SKU and says when the variant does not exist', async () => {
    signedIn(catalogManager, ['inventory.view']);
    inventoryApi();
    renderInventory(`/inventory/${IDS.taraSlv}/history`);
    expect(await screen.findByRole('heading', { name: 'Stock history' })).toBeInTheDocument();
    expect(await screen.findByText('No stock changes yet')).toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/inventory/lookup'))).toBe(false);
  });

  it('shows not found for an unknown variant', async () => {
    signedIn();
    inventoryApi();
    renderInventory('/inventory/f0000000-0000-4000-8000-000000000009/history');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
