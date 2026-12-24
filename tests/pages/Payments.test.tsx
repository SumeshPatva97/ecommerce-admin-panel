import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ORDERS, PAYMENTS, paymentsApi, renderPaymentPages } from '../msw/paymentsApi';
import { requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

describe('payments', () => {
  it('lists payment attempts with links to the payment and the order', async () => {
    signedIn();
    paymentsApi();
    renderPaymentPages('/payments');
    const table = await screen.findByRole('table', { name: 'Payments' });
    expect(within(table).getAllByRole('row')).toHaveLength(5);
    expect(screen.getByText('4 payments')).toBeInTheDocument();
    expect(requests).toContain('/admin/payments?limit=25&page=1');
    const first = within(table).getAllByRole('row')[1]!;
    expect(
      within(first).getByRole('link', { name: 'Payment ORD-261218-00001 attempt 1' }),
    ).toHaveAttribute('href', `/payments/${PAYMENTS.captured}`);
    expect(within(first).getByRole('link', { name: 'ORD-261218-00001' })).toHaveAttribute(
      'href',
      `/orders/${ORDERS.main}`,
    );
    expect(within(first).getByText('₹2,598')).toBeInTheDocument();
    expect(within(first).getByText('pay_mock_0001')).toBeInTheDocument();
    expect(within(first).getByText('Paid')).toBeInTheDocument();
    const sections = screen.getByRole('navigation', { name: 'Sections' });
    expect(within(sections).getByRole('link', { name: 'Refunds' })).toHaveAttribute(
      'href',
      '/refunds',
    );
  });

  it('keeps filters in the address and sends them to the API', async () => {
    signedIn();
    paymentsApi();
    const { user, location } = renderPaymentPages('/payments');
    await screen.findByRole('table', { name: 'Payments' });

    await user.selectOptions(screen.getByLabelText('Status'), 'FAILED');
    await waitFor(() => expect(location()).toBe('/payments?status=FAILED'));
    expect(await screen.findByText('1 payment')).toBeInTheDocument();
    expect(requests).toContain('/admin/payments?limit=25&page=1&status=FAILED');

    await user.selectOptions(screen.getByLabelText('Status'), '');
    await user.type(screen.getByLabelText('Search'), 'pay_mock_0005');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(location()).toBe('/payments?q=pay_mock_0005'));
    expect(await screen.findByText('1 payment')).toBeInTheDocument();

    await user.type(screen.getByLabelText('From'), '2026-12-20');
    await user.type(screen.getByLabelText('To'), '2026-12-10');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('The end date is before the start date.')).toBeInTheDocument();
    expect(location()).toBe('/payments?q=pay_mock_0005');

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(location()).toBe('/payments'));
  });

  it('shows a payment with its gateway transactions and the amount check', async () => {
    signedIn();
    paymentsApi();
    renderPaymentPages(`/payments/${PAYMENTS.captured}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Payment ORD-261218-00001' }),
    ).toBeInTheDocument();
    const txns = screen.getByRole('table', { name: 'Payment transactions' });
    expect(within(txns).getAllByRole('row')).toHaveLength(4);
    expect(within(txns).getByText('Gateway order created')).toBeInTheDocument();
    expect(within(txns).getAllByText('Verified')).toHaveLength(2);
    expect(within(txns).getByText('evt_mock_0001')).toBeInTheDocument();
    const summary = screen.getByRole('region', { name: 'Payment' });
    expect(within(summary).getByText('order_mock_0001')).toBeInTheDocument();
    expect(within(summary).getByText('Upi')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Check' })).toHaveTextContent(
      'The paid amount matches the order total.',
    );
    expect(screen.getByRole('link', { name: 'Refunds of this order' })).toHaveAttribute(
      'href',
      `/refunds?orderId=${ORDERS.main}`,
    );
  });

  it('flags a paid amount that differs from the order total', async () => {
    signedIn();
    paymentsApi();
    renderPaymentPages(`/payments/${PAYMENTS.mismatch}`);
    const check = await screen.findByRole('region', { name: 'Check' });
    expect(
      within(check).getByText(/The paid amount differs from the order total/),
    ).toBeInTheDocument();
  });

  it('shows why a payment failed', async () => {
    signedIn();
    paymentsApi();
    renderPaymentPages(`/payments/${PAYMENTS.failed}`);
    const summary = await screen.findByRole('region', { name: 'Payment' });
    expect(
      within(summary).getByText('BAD_REQUEST_ERROR · Payment declined by bank'),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Check' })).toHaveTextContent(
      'Nothing to check until the payment is captured.',
    );
  });

  it('hides the Refunds tab and links without refunds.view', async () => {
    signedIn(catalogManager, ['payments.view']);
    paymentsApi();
    renderPaymentPages(`/payments/${PAYMENTS.captured}`);
    await screen.findByRole('heading', { level: 1, name: 'Payment ORD-261218-00001' });
    expect(screen.queryByRole('link', { name: 'Refunds of this order' })).not.toBeInTheDocument();
  });

  it('is closed to staff without payments.view', async () => {
    signedIn(catalogManager, ['refunds.view']);
    paymentsApi();
    renderPaymentPages('/payments');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'You do not have access to this page',
    );
  });

  it('shows the not-found page for an unknown payment', async () => {
    signedIn();
    paymentsApi();
    renderPaymentPages('/payments/99999999-0000-4000-8000-000000000000');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/not found/i);
  });
});
