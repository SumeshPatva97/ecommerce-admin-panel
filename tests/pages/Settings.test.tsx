import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';

import { AppProviders } from '@/app/App';
import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { SettingsPage } from '@/routes/pages/settings/SettingsPage';

import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';
import { requireReauthOnce, settingsApi } from '../msw/settingsApi';

/** The settings route as the app will wire it (`settings.view`), without the shell. */
const routes: RouteObject[] = [
  {
    Component: RequireStaffAuth,
    children: [
      {
        element: <RequirePermission perm="settings.view" />,
        children: [{ path: 'settings', Component: SettingsPage }],
      },
      { path: 'tax/settings', element: <h1>GST settings</h1> },
    ],
  },
];

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders queryClient={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  const location = () => `${router.state.location.pathname}${router.state.location.search}`;
  return { user: userEvent.setup(), location };
}

type User = ReturnType<typeof userEvent.setup>;

async function confirmPassword(user: User) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

describe('settings', () => {
  it('lists the API groups as sections, leaving GST to GST & tax', async () => {
    signedIn();
    settingsApi();
    const { user, location } = renderAt('/settings');
    const store = await screen.findByRole('region', { name: 'Store' });
    expect(within(store).getByLabelText(/^store name/i)).toHaveValue('Asha Jewels');
    expect(within(store).getByLabelText(/^address/i)).toHaveValue(
      JSON.stringify({ line1: '1 MG Road', city: 'Pune' }, null, 2),
    );
    expect(within(store).getAllByText('Shown on the storefront')).toHaveLength(2);
    // Internal tracking codes are not shown.
    expect(within(store).getByText('Store display name')).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    expect(within(nav).getByRole('link', { name: 'Store' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).queryByRole('link', { name: 'Tax' })).not.toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'GST & tax' })).toHaveAttribute(
      'href',
      '/tax/settings',
    );

    await user.click(within(nav).getByRole('link', { name: 'Notifications' }));
    expect(location()).toBe('/settings?section=notifications');
    const notifications = await screen.findByRole('region', { name: 'Notifications' });
    expect(
      within(notifications).getByText(/hidden\. this value cannot be shown/i),
    ).toBeInTheDocument();
    expect(requests.filter((r) => r === '/admin/settings')).toHaveLength(1);
  });

  it('saves only the changed keys with their versions, after the password check', async () => {
    signedIn();
    const api = settingsApi();
    requireReauthOnce();
    const { user } = renderAt('/settings?section=checkout');
    const card = await screen.findByRole('region', { name: 'Checkout' });
    const qty = within(card).getByLabelText(/max quantity per cart line/i);
    await user.clear(qty);
    await user.type(qty, '8');
    await user.click(within(card).getByLabelText('Cash on delivery'));
    await user.type(within(card).getByLabelText(/note for the audit log/i), 'Festive sale');
    await user.click(within(card).getByRole('button', { name: 'Save checkout settings' }));
    await confirmPassword(user);
    expect(await screen.findByText('2 settings saved.')).toBeInTheDocument();

    const patches = callsTo('PATCH', '/admin/settings');
    expect(patches).toHaveLength(2);
    expect(patches[1]?.body).toEqual({
      changes: [
        { key: 'checkout.cod_enabled', value: true, version: 1 },
        { key: 'checkout.max_qty_per_line', value: 8, version: 1 },
      ],
      reason: 'Festive sale',
    });
    expect(api.rows.find((r) => r.key === 'checkout.max_qty_per_line')?.version).toBe(2);
    // The form starts again from the saved values and versions.
    expect(
      within(screen.getByRole('region', { name: 'Checkout' })).getByLabelText(
        /max quantity per cart line/i,
      ),
    ).toHaveValue('8');
  });

  it('checks values before sending them', async () => {
    signedIn();
    settingsApi();
    const { user } = renderAt('/settings?section=store');
    const card = await screen.findByRole('region', { name: 'Store' });
    const email = within(card).getByLabelText(/support email/i);
    await user.clear(email);
    await user.type(email, 'not-an-email');
    const address = within(card).getByLabelText(/^address/i);
    await user.clear(address);
    await user.type(address, 'plain text');
    await user.click(within(card).getByRole('button', { name: 'Save store settings' }));
    expect(await within(card).findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(within(card).getByText('Enter valid JSON (an object or a list).')).toBeInTheDocument();
    expect(within(card).getByLabelText(/support email/i)).toHaveAttribute('aria-invalid', 'true');
    expect(callsTo('PATCH', '/admin/settings')).toHaveLength(0);

    await user.clear(within(card).getByLabelText(/^address/i));
    await user.clear(within(card).getByLabelText(/support email/i));
    const qtyFree = within(card).getByLabelText(/^store name/i);
    await user.clear(qtyFree);
    await user.click(within(card).getByRole('button', { name: 'Save store settings' }));
    expect(await within(card).findByText('Enter the store name.')).toBeInTheDocument();
  });

  it('edits the pincode lists as plain text and names a wrong entry', async () => {
    signedIn();
    settingsApi();
    const { user } = renderAt('/settings?section=shipping');
    const card = await screen.findByRole('region', { name: 'Shipping' });
    const save = within(card).getByRole('button', { name: 'Save shipping settings' });
    const none = within(card).getByLabelText(/^no delivery to these pincodes/i);
    expect(none).toHaveValue('793001\n79');
    await user.clear(none);
    await user.type(none, '793001, 56000');
    await user.click(save);
    expect(await within(card).findByText(/^Not a pincode: 56000\./)).toBeInTheDocument();
    expect(callsTo('PATCH', '/admin/settings')).toHaveLength(0);

    await user.type(none, '1{enter}793 793001');
    const cod = within(card).getByLabelText(/^no cash on delivery to these pincodes/i);
    await user.type(cod, '110001');
    await user.click(save);
    expect(await screen.findByText('2 settings saved.')).toBeInTheDocument();
    expect(callsTo('PATCH', '/admin/settings')[0]?.body).toEqual({
      changes: [
        { key: 'shipping.cod_blocked_pincodes', value: ['110001'], version: 1 },
        {
          key: 'shipping.unserviceable_pincodes',
          value: ['793001', '560001', '793'],
          version: 1,
        },
      ],
    });

    // A list can be emptied again.
    const again = await screen.findByRole('region', { name: 'Shipping' });
    await user.clear(within(again).getByLabelText(/^no cash on delivery to these pincodes/i));
    await user.click(within(again).getByRole('button', { name: 'Save shipping settings' }));
    await waitFor(() => expect(callsTo('PATCH', '/admin/settings')).toHaveLength(2));
    expect(callsTo('PATCH', '/admin/settings')[1]?.body).toEqual({
      changes: [{ key: 'shipping.cod_blocked_pincodes', value: [], version: 2 }],
    });
  });

  it('sets the cash-on-delivery limit and switches online payment off', async () => {
    signedIn();
    settingsApi();
    const { user } = renderAt('/settings?section=checkout');
    const card = await screen.findByRole('region', { name: 'Checkout' });
    const save = within(card).getByRole('button', { name: 'Save checkout settings' });
    const limit = within(card).getByLabelText(/largest order for cash on delivery/i);
    await user.clear(limit);
    await user.type(limit, '3000');
    await user.click(save);
    expect(
      await within(card).findByText('Use an amount with 2 decimals, e.g. 5000.00.'),
    ).toBeInTheDocument();
    await user.type(limit, '.00');
    await user.click(within(card).getByLabelText('Online payment'));
    await user.click(save);
    expect(await screen.findByText('2 settings saved.')).toBeInTheDocument();
    expect(callsTo('PATCH', '/admin/settings')[0]?.body).toEqual({
      changes: [
        { key: 'checkout.cod_max_order_amount', value: '3000.00', version: 1 },
        { key: 'checkout.online_payment_enabled', value: false, version: 1 },
      ],
    });
  });

  it('puts an API field error on its field', async () => {
    signedIn();
    settingsApi();
    const { user } = renderAt('/settings');
    const card = await screen.findByRole('region', { name: 'Store' });
    const name = within(card).getByLabelText(/^store name/i);
    await user.clear(name);
    await user.type(name, 'Taken');
    await user.click(within(card).getByRole('button', { name: 'Save store settings' }));
    expect(await within(card).findByText('That name is reserved.')).toBeInTheDocument();
    expect(within(card).getByLabelText(/^store name/i)).toHaveAttribute('aria-invalid', 'true');
  });

  it('explains a conflict and reloads the current values', async () => {
    signedIn();
    const api = settingsApi();
    const { user } = renderAt('/settings?section=reviews');
    const card = await screen.findByRole('region', { name: 'Reviews' });
    api.changeElsewhere('reviews.moderation_mode', 'POST');
    await user.selectOptions(within(card).getByLabelText('Review moderation'), 'POST');
    await user.click(within(card).getByRole('button', { name: 'Save reviews settings' }));
    expect(
      await within(card).findByText('Settings were changed by someone else. Reload and retry.'),
    ).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Reload settings' }));
    await waitFor(() =>
      expect(
        screen.queryByText('Settings were changed by someone else. Reload and retry.'),
      ).not.toBeInTheDocument(),
    );
    expect(requests.filter((r) => r === '/admin/settings')).toHaveLength(2);
    expect(screen.getByLabelText('Review moderation')).toHaveValue('POST');
  });

  it('is read-only without settings.update', async () => {
    signedIn(catalogManager, ['settings.view']);
    settingsApi();
    renderAt('/settings');
    const card = await screen.findByRole('region', { name: 'Store' });
    expect(screen.getByText('You can see settings but not change them.')).toBeInTheDocument();
    expect(within(card).getByLabelText(/^store name/i)).toBeDisabled();
    expect(within(card).queryByRole('button', { name: /save/i })).not.toBeInTheDocument();
    // No tax.view: no pointer to GST & tax.
    expect(screen.queryByRole('link', { name: 'GST & tax' })).not.toBeInTheDocument();
  });

  it('refuses the page without settings.view', async () => {
    signedIn(catalogManager, ['dashboard.view']);
    settingsApi();
    renderAt('/settings');
    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this page' }),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/settings'))).toBe(false);
  });
});
