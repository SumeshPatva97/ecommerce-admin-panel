import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  CUSTOMER_IDS,
  customersApi,
  renderCustomerPages,
  requireReauthOnce,
} from '../msw/customersApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

type User = ReturnType<typeof renderCustomerPages>['user'];

const actions = () => screen.findByRole('region', { name: 'Account actions' });
const buttonNames = (region: HTMLElement) =>
  within(region)
    .getAllByRole('button')
    .map((b) => b.textContent);

async function confirmPassword(user: User) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

describe('customer detail', () => {
  it('shows the profile, orders, addresses and notification choices', async () => {
    signedIn();
    customersApi();
    renderCustomerPages(`/customers/${CUSTOMER_IDS.meera}`, { listSearch: 'status=ACTIVE' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Meera Iyer' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Customers' })).toHaveAttribute(
      'href',
      '/customers?status=ACTIVE',
    );
    expect(screen.getByRole('link', { name: 'Activity' })).toHaveAttribute(
      'href',
      `/audit-logs?entityType=User&entityId=${CUSTOMER_IDS.meera}`,
    );

    const profile = screen.getByRole('region', { name: 'Profile' });
    expect(within(profile).getByText('meera@example.com')).toBeInTheDocument();
    expect(within(profile).getByText('+919876543210')).toBeInTheDocument();
    expect(within(profile).getAllByText('Verified')).toHaveLength(2);

    const orders = screen.getByRole('region', { name: 'Orders' });
    expect(within(orders).getByText('₹18,498')).toBeInTheDocument();
    const table = within(orders).getByRole('table', { name: 'Latest orders' });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getByRole('link', { name: 'ORD-261212-00002' })).toHaveAttribute(
      'href',
      '/orders/49000000-0000-4000-8000-000000000002',
    );
    expect(within(table).getByText('Shipped')).toBeInTheDocument();
    expect(
      within(orders).getByRole('link', { name: 'Search all orders by this email' }),
    ).toHaveAttribute('href', '/orders?q=meera%40example.com');

    const addresses = screen.getByRole('region', { name: 'Addresses' });
    expect(within(addresses).getByText('Default')).toBeInTheDocument();
    expect(within(addresses).getByText('TN 600001')).toBeInTheDocument();
    expect(within(addresses).getByText('GSTIN 33ABCDE1234F1Z5')).toBeInTheDocument();

    const prefs = screen.getByRole('region', { name: 'Notifications and consent' });
    expect(prefs).toHaveTextContent('Email · Offers and news: opted in');
    expect(prefs).toHaveTextContent('WhatsApp · Offers and news: opted out on 20 Dec 2026');
    expect(prefs).toHaveTextContent('from signup · text v1');

    expect(buttonNames(await actions())).toEqual(['Suspend account', 'Disable account']);
  });

  it('suspends the account with a reason', async () => {
    signedIn();
    customersApi();
    const { user } = renderCustomerPages(`/customers/${CUSTOMER_IDS.meera}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Suspend account' }));
    const dialog = await screen.findByRole('dialog', { name: 'Suspend account?' });
    expect(within(dialog).getByText('The customer is signed out on every device.')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Suspend account' }));
    expect(await within(dialog).findByText('Write the reason for this change.')).toBeVisible();
    expect(within(dialog).getByLabelText(/^reason/i)).toHaveAttribute('aria-invalid', 'true');
    expect(callsTo('PATCH', `/admin/customers/${CUSTOMER_IDS.meera}/status`)).toHaveLength(0);

    await user.type(within(dialog).getByLabelText(/^reason/i), '  Chargeback fraud  ');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend account' }));
    expect(
      await screen.findByText('Account suspended. 2 active sessions were ended.'),
    ).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/customers/${CUSTOMER_IDS.meera}/status`)[0]?.body).toEqual({
      status: 'SUSPENDED',
      reason: 'Chargeback fraud',
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(within(screen.getByRole('banner')).getByText('Suspended')).toBeInTheDocument(),
    );
    expect(buttonNames(await actions())).toEqual(['Reactivate account', 'Disable account']);
  });

  it('asks for the password again when the API wants it, then reactivates', async () => {
    signedIn();
    customersApi();
    requireReauthOnce();
    const { user } = renderCustomerPages(`/customers/${CUSTOMER_IDS.kabir}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Reactivate account' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reactivate account?' });
    await user.type(within(dialog).getByLabelText(/^reason/i), 'Verified by phone');
    await user.click(within(dialog).getByRole('button', { name: 'Reactivate account' }));
    await confirmPassword(user);
    expect(
      await screen.findByText('Account reactivated. 2 active sessions were ended.'),
    ).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/customers/${CUSTOMER_IDS.kabir}/status`)).toHaveLength(2);
    expect(callsTo('POST', '/admin/auth/reauth')).toHaveLength(1);
  });

  it('reloads the customer when the status changed meanwhile', async () => {
    signedIn();
    const customers = customersApi();
    const { user } = renderCustomerPages(`/customers/${CUSTOMER_IDS.meera}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Disable account' }));
    const dialog = await screen.findByRole('dialog', { name: 'Disable account?' });
    customers.find((c) => c.id === CUSTOMER_IDS.meera)!.status = 'DISABLED';
    await user.type(within(dialog).getByLabelText(/^reason/i), 'Closed on request');
    await user.click(within(dialog).getByRole('button', { name: 'Disable account' }));
    expect(await screen.findByText(/This account changed meanwhile/)).toBeInTheDocument();
    await waitFor(() =>
      expect(within(screen.getByRole('banner')).getByText('Disabled')).toBeInTheDocument(),
    );
    expect(buttonNames(await actions())).toEqual(['Reactivate account', 'Suspend account']);
  });

  it('never offers to activate an unverified account', async () => {
    signedIn();
    customersApi();
    renderCustomerPages(`/customers/${CUSTOMER_IDS.unverified}`);
    const bar = await actions();
    expect(buttonNames(bar)).toEqual(['Suspend account', 'Disable account']);
    expect(bar).toHaveTextContent(
      'The account becomes active when the customer verifies their email.',
    );
    expect(screen.getByRole('region', { name: 'Orders' })).toHaveTextContent('No orders yet.');
    expect(screen.getByRole('region', { name: 'Addresses' })).toHaveTextContent(
      'No saved addresses.',
    );
  });

  it('is read-only without customers.update, and order numbers are plain without orders.view', async () => {
    signedIn(catalogManager, ['customers.view']);
    customersApi();
    renderCustomerPages(`/customers/${CUSTOMER_IDS.meera}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Meera Iyer' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Account actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Activity' })).not.toBeInTheDocument();
    const orders = screen.getByRole('region', { name: 'Orders' });
    expect(within(orders).queryByRole('link')).not.toBeInTheDocument();
    expect(within(orders).getAllByText('ORD-261212-00002').length).toBeGreaterThan(0);
  });

  it('says when an account was anonymised', async () => {
    signedIn();
    customersApi();
    renderCustomerPages(`/customers/${CUSTOMER_IDS.anonymised}`);
    expect(
      await screen.findByText(
        'This account was anonymised on 15 Dec 2026. Personal details were removed.',
      ),
    ).toBeInTheDocument();
  });

  it('shows "not found" for an unknown customer', async () => {
    signedIn();
    customersApi();
    renderCustomerPages(`/customers/${CUSTOMER_IDS.unknown}`);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/not found/i);
  });

  it('does not ask the API for a malformed id', async () => {
    signedIn();
    customersApi();
    renderCustomerPages('/customers/not-a-uuid');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/not found/i);
    expect(requests.some((r) => r.startsWith('/admin/customers'))).toBe(false);
  });
});
