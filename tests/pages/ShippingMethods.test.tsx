import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { etaText, methodBody, methodSchema, methodValues } from '@/features/shipments';

import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';
import {
  METHODS,
  renderMethodPages,
  requireMethodReauthOnce,
  shippingMethodsApi,
} from '../msw/shippingMethodsApi';

type User = ReturnType<typeof renderMethodPages>['user'];

const table = () => screen.findByRole('table', { name: 'Shipping methods' });

async function confirmPassword(user: User) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

describe('shipping methods list', () => {
  it('lists methods with type, charge, free-above, delivery days, COD and status', async () => {
    signedIn();
    shippingMethodsApi();
    renderMethodPages('/shipping/methods');
    const rows = within(await table())
      .getAllByRole('row')
      .slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Standard delivery');
    expect(rows[0]).toHaveTextContent('STANDARD');
    expect(rows[0]).toHaveTextContent('Free above an amount');
    expect(rows[0]).toHaveTextContent('₹79');
    expect(rows[0]).toHaveTextContent('Shop setting');
    expect(rows[0]).toHaveTextContent('3–5 days');
    expect(rows[0]).toHaveTextContent('Yes · fee ₹49');
    expect(within(rows[0]!).getByText('Active')).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent('₹149.50');
    expect(rows[1]).toHaveTextContent('₹4,999');
    expect(rows[1]).toHaveTextContent('Up to 2 days');
    expect(within(rows[1]!).getByText('Inactive')).toBeInTheDocument();
    expect(within(rows[0]!).getByRole('link', { name: 'Standard delivery' })).toHaveAttribute(
      'href',
      `/shipping/methods/${METHODS.standard}`,
    );
    expect(screen.getByRole('link', { name: 'New shipping method' })).toBeInTheDocument();
    expect(requests).toContain('/admin/shipping/methods?limit=25&page=1');
  });

  it('is a tab of Shipments and filters through the address', async () => {
    signedIn();
    shippingMethodsApi();
    const { user, location } = renderMethodPages('/shipments');
    const tabs = await screen.findByRole('navigation', { name: 'Sections' });
    await user.click(within(tabs).getByRole('link', { name: 'Shipping methods' }));
    await table();
    expect(location()).toBe('/shipping/methods');

    await user.selectOptions(screen.getByLabelText('Status'), 'DELETED');
    await waitFor(() => expect(location()).toBe('/shipping/methods?status=DELETED'));
    expect(await screen.findByText('Old post')).toBeInTheDocument();
    expect(within(await table()).getByText('Deleted')).toBeInTheDocument();
  });

  it('hides New for staff without shipping.create', async () => {
    signedIn(catalogManager, ['shipping.view']);
    shippingMethodsApi();
    renderMethodPages('/shipping/methods');
    await table();
    expect(screen.queryByRole('link', { name: 'New shipping method' })).not.toBeInTheDocument();
  });
});

describe('shipping method form', () => {
  it('creates a method and sends only what the API accepts', async () => {
    signedIn();
    shippingMethodsApi();
    const { user, location } = renderMethodPages('/shipping/methods/new');
    await user.type(await screen.findByLabelText(/^name/i), 'Same day');
    await user.type(screen.getByLabelText(/^code/i), 'same_day');
    await user.type(screen.getByLabelText(/^charge \(/i), '199');
    await user.type(screen.getByLabelText(/^delivery days from/i), '0');
    await user.type(screen.getByLabelText(/^delivery days to/i), '1');
    await user.click(screen.getByRole('button', { name: 'Create shipping method' }));
    expect(await screen.findByText('Shipping method created.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/shipping/methods')[0]?.body).toEqual({
      code: 'SAME_DAY',
      name: 'Same day',
      description: null,
      rateType: 'FLAT',
      charge: '199',
      freeAbove: null,
      estimatedDaysMin: 0,
      estimatedDaysMax: 1,
      codAllowed: false,
      codCharge: '0',
      status: 'ACTIVE',
      sortOrder: 0,
    });
    expect(location()).toMatch(/^\/shipping\/methods\/53000000-/);
  });

  it('checks the fields before saving', async () => {
    signedIn();
    shippingMethodsApi();
    const { user } = renderMethodPages('/shipping/methods/new');
    await user.type(await screen.findByLabelText(/^name/i), 'X');
    await user.type(screen.getByLabelText(/^code/i), 'bad-code');
    await user.type(screen.getByLabelText(/^charge \(/i), '9.999');
    await user.type(screen.getByLabelText(/^delivery days from/i), '7');
    await user.type(screen.getByLabelText(/^delivery days to/i), '3');
    await user.click(screen.getByRole('checkbox', { name: /cash on delivery allowed/i }));
    await user.clear(screen.getByLabelText(/^cod fee/i));
    await user.click(screen.getByRole('button', { name: 'Create shipping method' }));
    expect(await screen.findByText('At least 2 characters.')).toBeInTheDocument();
    expect(screen.getByText('Use 2–20 capital letters or underscores.')).toBeInTheDocument();
    expect(
      screen.getAllByText('Use an amount with up to 2 decimals, e.g. 99 or 49.50.'),
    ).toHaveLength(2);
    expect(screen.getByText('Minimum days must not exceed maximum days.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/shipping/methods')).toHaveLength(0);
  });

  it('shows a duplicate code from the API on the field', async () => {
    signedIn();
    shippingMethodsApi();
    const { user } = renderMethodPages('/shipping/methods/new');
    await user.type(await screen.findByLabelText(/^name/i), 'Another');
    await user.type(screen.getByLabelText(/^code/i), 'EXPRESS');
    await user.type(screen.getByLabelText(/^charge \(/i), '50');
    await user.click(screen.getByRole('button', { name: 'Create shipping method' }));
    expect(
      await screen.findByText('Shipping method code "EXPRESS" already exists.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^code/i)).toHaveAttribute('aria-invalid', 'true');
  });

  it('edits a method after confirming the password when asked', async () => {
    signedIn();
    const { methods } = shippingMethodsApi();
    requireMethodReauthOnce();
    const { user } = renderMethodPages(`/shipping/methods/${METHODS.express}`);
    const charge = await screen.findByLabelText(/^charge \(/i);
    expect(charge).toHaveValue('149.50');
    expect(screen.getByLabelText(/^free above/i)).toHaveValue('4999');
    await user.clear(charge);
    await user.type(charge, '129');
    await user.click(screen.getByRole('checkbox', { name: /^active/i }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await confirmPassword(user);
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/shipping/methods/${METHODS.express}`)).toHaveLength(2);
    expect(methods.find((m) => m.id === METHODS.express)).toMatchObject({
      charge: '129',
      status: 'ACTIVE',
    });
  });

  it('warns that weight and zone types are charged flat for now', async () => {
    signedIn();
    shippingMethodsApi();
    const { user } = renderMethodPages('/shipping/methods/new');
    await user.selectOptions(await screen.findByLabelText(/^type/i), 'WEIGHT_BASED');
    expect(screen.getByText(/does not price by weight or zone yet/)).toBeInTheDocument();
  });

  it('refuses to delete a method used by orders and deletes an unused one', async () => {
    signedIn();
    shippingMethodsApi();
    const used = renderMethodPages(`/shipping/methods/${METHODS.standard}`);
    await used.user.click(await screen.findByRole('button', { name: 'Delete shipping method' }));
    let dialog = await screen.findByRole('dialog', { name: 'Delete Standard delivery?' });
    await used.user.click(within(dialog).getByRole('button', { name: 'Delete shipping method' }));
    expect(
      await within(dialog).findByText(
        'This shipping method is used by orders; deactivate it instead.',
      ),
    ).toBeInTheDocument();
    used.unmount();

    const unused = renderMethodPages(`/shipping/methods/${METHODS.express}`);
    await unused.user.click(await screen.findByRole('button', { name: 'Delete shipping method' }));
    dialog = await screen.findByRole('dialog', { name: 'Delete Express?' });
    await unused.user.click(within(dialog).getByRole('button', { name: 'Delete shipping method' }));
    await waitFor(() => expect(unused.location()).toBe('/shipping/methods'));
    expect(callsTo('DELETE', `/admin/shipping/methods/${METHODS.express}`)).toHaveLength(1);
  });

  it('shows a deleted method read-only', async () => {
    signedIn();
    shippingMethodsApi();
    renderMethodPages(`/shipping/methods/${METHODS.old}`);
    expect(
      await screen.findByText(
        'This shipping method is deleted. It stays on the orders that used it.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Delete shipping method' }),
    ).not.toBeInTheDocument();
  });

  it('is read-only for staff with only shipping.view', async () => {
    signedIn(catalogManager, ['shipping.view']);
    shippingMethodsApi();
    renderMethodPages(`/shipping/methods/${METHODS.express}`);
    expect(
      await screen.findByText('You can see this shipping method but not change it.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^charge \(/i)).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: 'Delete shipping method' }),
    ).not.toBeInTheDocument();
  });
});

describe('shipping method helpers', () => {
  it('writes delivery days as text', () => {
    expect(etaText(3, 5)).toBe('3–5 days');
    expect(etaText(1, 1)).toBe('1 day');
    expect(etaText(null, 2)).toBe('Up to 2 days');
    expect(etaText(4, null)).toBe('From 4 days');
    expect(etaText(null, null)).toBe('—');
  });

  it('sends a zero COD fee when COD is off', () => {
    const values = methodSchema.parse({
      ...methodValues(null),
      code: 'std',
      name: 'Standard',
      charge: '50',
      codCharge: '',
    });
    expect(methodBody(values)).toMatchObject({ code: 'STD', codAllowed: false, codCharge: '0' });
  });
});
