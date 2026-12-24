import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ORDERS, paymentsApi, REFUNDS, renderPaymentPages } from '../msw/paymentsApi';
import { requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

describe('refund list', () => {
  it('lists refunds with links to the refund and the order', async () => {
    signedIn();
    paymentsApi();
    renderPaymentPages('/refunds');
    const table = await screen.findByRole('table', { name: 'Refunds' });
    expect(within(table).getAllByRole('row')).toHaveLength(10);
    expect(screen.getByText('9 refunds')).toBeInTheDocument();
    expect(requests).toContain('/admin/refunds?limit=25&page=1');
    const first = within(table).getAllByRole('row')[1]!;
    expect(within(first).getByRole('link', { name: 'RFD-261211-00001' })).toHaveAttribute(
      'href',
      `/refunds/${REFUNDS.requested}`,
    );
    expect(within(first).getByRole('link', { name: 'ORD-261218-00004' })).toHaveAttribute(
      'href',
      `/orders/${ORDERS.other}`,
    );
    expect(within(first).getByText('₹1,299')).toBeInTheDocument();
    expect(within(first).getByText('Item damaged')).toBeInTheDocument();
    expect(within(first).getByText('Requested')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All' })).toHaveAttribute('aria-current', 'page');
  });

  it('switches views and keeps filters in the address', async () => {
    signedIn();
    paymentsApi();
    const { user, location } = renderPaymentPages('/refunds');
    await screen.findByRole('table', { name: 'Refunds' });

    await user.click(screen.getByRole('link', { name: 'To approve' }));
    await waitFor(() => expect(location()).toBe('/refunds?status=REQUESTED'));
    expect(await screen.findByText('3 refunds')).toBeInTheDocument();
    expect(requests).toContain('/admin/refunds?limit=25&page=1&status=REQUESTED');

    await user.selectOptions(screen.getByLabelText('Method'), 'BANK_TRANSFER');
    await waitFor(() => expect(location()).toBe('/refunds?status=REQUESTED&method=BANK_TRANSFER'));
    expect(await screen.findByText('1 refund')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search'), 'nothing-like-this');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('No refunds match these filters')).toBeInTheDocument();
    expect(requests).toContain(
      '/admin/refunds?limit=25&method=BANK_TRANSFER&page=1&q=nothing-like-this&status=REQUESTED',
    );
  });

  it('shows the refunds of one order', async () => {
    signedIn();
    paymentsApi();
    renderPaymentPages(`/refunds?orderId=${ORDERS.partial}`);
    expect(await screen.findByText('2 refunds')).toBeInTheDocument();
    expect(screen.getByText(/Showing the refunds of one order/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the order' })).toHaveAttribute(
      'href',
      `/orders/${ORDERS.partial}`,
    );
    expect(requests).toContain(`/admin/refunds?limit=25&orderId=${ORDERS.partial}&page=1`);
  });

  it('hides the Payments tab without payments.view', async () => {
    signedIn(catalogManager, ['refunds.view']);
    paymentsApi();
    renderPaymentPages('/refunds');
    await screen.findByRole('table', { name: 'Refunds' });
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
  });
});
