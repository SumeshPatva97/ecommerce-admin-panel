import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  IDS,
  inventoryApi,
  renderInventory,
  requireInventoryReauthOnce,
} from '../msw/inventoryApi';
import { callsTo } from '../msw/server';
import { signedIn } from '../msw/session';

type User = ReturnType<typeof renderInventory>['user'];

const MOVEMENTS = '/admin/inventory/movements';

async function scan(user: User, code: string) {
  const field = screen.getByLabelText(/^scan or enter sku/i);
  await user.type(field, `${code}{Enter}`);
}

async function confirmPassword(user: User) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

describe('stock movement', () => {
  it('records a stock-in from scans with a reference and unit cost', async () => {
    signedIn();
    inventoryApi();
    const { user } = renderInventory('/inventory/movements/new');
    const field = await screen.findByLabelText(/^scan or enter sku/i);
    await waitFor(() => expect(field).toHaveFocus());
    await scan(user, 'ear-meera-gld-m');
    expect(await screen.findByText('Added EAR-MEERA-GLD-M.')).toBeInTheDocument();
    await scan(user, 'EAR-MEERA-GLD-M');
    expect(await screen.findByText('EAR-MEERA-GLD-M: quantity is now 2.')).toBeInTheDocument();
    await scan(user, 'NCK-TEMPLE');
    await screen.findByText('Added NCK-TEMPLE.');

    const items = screen.getByRole('table', { name: 'Movement items' });
    expect(within(items).getByText('Meera Kundan Jhumka · Gold / Medium')).toBeInTheDocument();
    expect(screen.getByLabelText('Quantity for EAR-MEERA-GLD-M')).toHaveValue('2');

    await user.selectOptions(screen.getByLabelText('Reason'), 'PURCHASE');
    await user.type(screen.getByLabelText(/^reference/i), 'GRN-2612-001');
    await user.type(screen.getByLabelText('Unit cost for EAR-MEERA-GLD-M (optional)'), '510.5');
    const quantity = screen.getByLabelText('Quantity for NCK-TEMPLE');
    await user.clear(quantity);
    await user.type(quantity, '20');
    await user.click(screen.getByRole('button', { name: 'Save movement' }));

    const saved = await screen.findByRole('table', { name: 'Saved changes' });
    expect(screen.getByText('Movement saved for 2 items.')).toBeInTheDocument();
    expect(within(saved).getByRole('link', { name: 'EAR-MEERA-GLD-M' })).toHaveAttribute(
      'href',
      `/inventory/${IDS.meeraM}/history?sku=EAR-MEERA-GLD-M`,
    );
    const call = callsTo('POST', MOVEMENTS)[0];
    expect(call?.body).toEqual({
      type: 'STOCK_IN',
      reasonCode: 'PURCHASE',
      reference: 'GRN-2612-001',
      items: [
        { variantId: IDS.meeraM, quantity: 2, unitCost: '510.5' },
        { variantId: IDS.templeStd, quantity: 20 },
      ],
    });
    expect(call?.headers.get('idempotency-key')).toMatch(/^[0-9a-f-]{36}$/);
    expect(screen.queryByRole('table', { name: 'Movement items' })).not.toBeInTheDocument();
  });

  it('asks for a reason and a note before an adjustment is sent', async () => {
    signedIn();
    inventoryApi();
    const { user } = renderInventory('/inventory/movements/new');
    await screen.findByLabelText(/^scan or enter sku/i);
    await user.click(screen.getByRole('button', { name: 'Save movement' }));
    expect(await screen.findByText('Choose a reason.')).toBeInTheDocument();
    expect(screen.getByText('Add at least one item.')).toBeInTheDocument();

    await scan(user, 'NCK-TEMPLE');
    await screen.findByText('Added NCK-TEMPLE.');
    await user.selectOptions(screen.getByLabelText('Type'), 'ADJUSTMENT_DECREASE');
    await user.selectOptions(screen.getByLabelText('Reason'), 'CYCLE_COUNT');
    expect(screen.queryByLabelText('Unit cost for NCK-TEMPLE (optional)')).not.toBeInTheDocument();
    const quantity = screen.getByLabelText('Quantity for NCK-TEMPLE');
    await user.clear(quantity);
    await user.type(quantity, '0');
    await user.click(screen.getByRole('button', { name: 'Save movement' }));
    const note = screen.getByLabelText(/^note/i);
    expect(
      await screen.findByText('A note is needed for adjustments and for reason Other.'),
    ).toBeInTheDocument();
    expect(note).toHaveAccessibleDescription(/A note is needed for adjustments/);
    expect(quantity).toHaveAccessibleDescription('Enter a whole number from 1 to 100000.');
    expect(callsTo('POST', MOVEMENTS)).toHaveLength(0);

    await user.type(note, 'Counted 44');
    await user.clear(quantity);
    await user.type(quantity, '1');
    await user.click(screen.getByRole('button', { name: 'Save movement' }));
    expect(await screen.findByText('Movement saved for 1 item.')).toBeInTheDocument();
    expect(callsTo('POST', MOVEMENTS)[0]?.body).toEqual({
      type: 'ADJUSTMENT_DECREASE',
      reasonCode: 'CYCLE_COUNT',
      note: 'Counted 44',
      items: [{ variantId: IDS.templeStd, quantity: 1 }],
    });
  });

  it('puts an insufficient-stock answer on the line it is about', async () => {
    signedIn();
    inventoryApi();
    const { user } = renderInventory('/inventory/movements/new?sku=EAR-MEERA-GLD-M');
    const items = await screen.findByRole('table', { name: 'Movement items' });
    expect(
      await within(items).findByText('Meera Kundan Jhumka · Gold / Medium'),
    ).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Type'), 'STOCK_OUT');
    await user.selectOptions(screen.getByLabelText('Reason'), 'DAMAGED');
    const quantity = screen.getByLabelText('Quantity for EAR-MEERA-GLD-M');
    await user.clear(quantity);
    await user.type(quantity, '5');
    await user.click(screen.getByRole('button', { name: 'Save movement' }));
    const message = 'Cannot remove 5 units of EAR-MEERA-GLD-M: only 2 are unreserved.';
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(quantity).toHaveAccessibleDescription(message);
    expect(callsTo('POST', MOVEMENTS)[0]?.body).toMatchObject({
      items: [{ sku: 'EAR-MEERA-GLD-M', quantity: 5 }],
    });

    // A second attempt is a new request with a new key.
    await user.clear(quantity);
    await user.type(quantity, '2');
    await user.click(screen.getByRole('button', { name: 'Save movement' }));
    expect(await screen.findByText('Movement saved for 1 item.')).toBeInTheDocument();
    const [first, second] = callsTo('POST', MOVEMENTS);
    expect(first?.headers.get('idempotency-key')).not.toBe(second?.headers.get('idempotency-key'));
  });

  it('adds pasted lines and shows which SKU the API did not find', async () => {
    signedIn();
    inventoryApi();
    const { user } = renderInventory('/inventory/movements/new');
    await screen.findByLabelText(/^scan or enter sku/i);
    await user.click(screen.getByText('Paste a list'));
    const box = screen.getByLabelText('SKU and quantity, one item per line');
    await user.type(box, 'sku,quantity{Enter}rng-tara-slv, 3{Enter}bad line here{Enter}XYZ-404 7');
    await user.click(screen.getByRole('button', { name: 'Add lines' }));
    expect(await screen.findByText('Lines not understood: 3.')).toBeInTheDocument();
    expect(box).toHaveAccessibleDescription(/Lines not understood: 3\./);
    expect(screen.getByLabelText('Quantity for RNG-TARA-SLV')).toHaveValue('3');
    expect(screen.getByLabelText('Quantity for XYZ-404')).toHaveValue('7');
    expect(screen.getAllByText('Checked when you save')).toHaveLength(2);

    await user.selectOptions(screen.getByLabelText('Reason'), 'INITIAL_STOCK');
    await user.click(screen.getByRole('button', { name: 'Save movement' }));
    expect(await screen.findByText('Variant not found.')).toBeInTheDocument();
    expect(screen.getByLabelText('Quantity for XYZ-404')).toHaveAccessibleDescription(
      'Variant not found.',
    );
    expect(callsTo('POST', MOVEMENTS)[0]?.body).toEqual({
      type: 'STOCK_IN',
      reasonCode: 'INITIAL_STOCK',
      items: [
        { sku: 'RNG-TARA-SLV', quantity: 3 },
        { sku: 'XYZ-404', quantity: 7 },
      ],
    });

    await user.click(screen.getByRole('button', { name: 'Remove XYZ-404' }));
    await user.click(screen.getByRole('button', { name: 'Save movement' }));
    expect(await screen.findByText('Movement saved for 1 item.')).toBeInTheDocument();
  });

  it('asks for the password when the API wants it and sends the same request again', async () => {
    signedIn();
    inventoryApi();
    requireInventoryReauthOnce();
    const { user } = renderInventory('/inventory/movements/new?sku=NCK-TEMPLE');
    await screen.findByRole('table', { name: 'Movement items' });
    await user.selectOptions(screen.getByLabelText('Reason'), 'PURCHASE');
    await user.click(screen.getByRole('button', { name: 'Save movement' }));
    await confirmPassword(user);
    expect(await screen.findByText('Movement saved for 1 item.')).toBeInTheDocument();
    const [refused, repeated] = callsTo('POST', MOVEMENTS);
    expect(refused?.body).toEqual(repeated?.body);
    expect(repeated?.headers.get('idempotency-key')).toBe(refused?.headers.get('idempotency-key'));
    expect(callsTo('POST', '/admin/auth/reauth')).toHaveLength(1);
  });
});
