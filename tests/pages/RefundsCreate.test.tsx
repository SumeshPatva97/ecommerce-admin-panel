import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LINES, ORDERS, paymentsApi, renderPaymentPages } from '../msw/paymentsApi';
import { callsTo } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

type User = ReturnType<typeof renderPaymentPages>['user'];

async function fillReason(user: User, details = 'Customer returned it') {
  await user.selectOptions(screen.getByLabelText(/^reason/i), 'CUSTOMER_REQUEST');
  await user.type(screen.getByLabelText(/^details/i), details);
}

describe('create refund', () => {
  it('requests a full refund for the amount the staff member confirmed', async () => {
    signedIn();
    paymentsApi();
    const { user, location } = renderPaymentPages(`/refunds/new?orderId=${ORDERS.main}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Refund for ORD-261218-00001' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Everything left (₹2,598)')).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Review refund' }));
    expect(await screen.findByText('Choose a reason.')).toBeInTheDocument();
    expect(screen.getByText('Write a short reason.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await fillReason(user);
    await user.click(screen.getByRole('button', { name: 'Review refund' }));
    const dialog = await screen.findByRole('dialog', { name: 'Request a refund of ₹2,598?' });
    expect(
      within(dialog).getByText('Order ORD-261218-00001 · refund to: Original payment method.'),
    ).toBeInTheDocument();
    expect(callsTo('POST', '/admin/refunds')).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Request ₹2,598' }));

    expect(
      await screen.findByText(
        'Refund RFD-261224-00101 for ₹2,598 requested. It needs approval before any money moves.',
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(location()).toBe('/refunds/51000000-0000-4000-8000-000000000101'));
    const sent = callsTo('POST', '/admin/refunds');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toEqual({
      orderId: ORDERS.main,
      method: 'ORIGINAL_PAYMENT_METHOD',
      reasonCode: 'CUSTOMER_REQUEST',
      reason: 'Customer returned it',
      amount: '2598.00',
    });
    expect(sent[0]!.headers.get('idempotency-key')).toMatch(/^[0-9a-f-]{36}$/);
    expect(within(screen.getByRole('banner')).getByText('Requested')).toBeInTheDocument();
  });

  it('refunds chosen items and confirms again when the API works out another amount', async () => {
    signedIn();
    paymentsApi();
    const { user } = renderPaymentPages(`/refunds/new?orderId=${ORDERS.partial}`);
    expect(await screen.findByLabelText('Everything left (₹333.34)')).toBeChecked();
    await user.click(screen.getByLabelText('Chosen items'));
    const qty = screen.getByLabelText('Quantity to refund of Kundan Pearl Jhumkas Gold');
    await user.type(qty, '3');
    await fillReason(user, 'One more piece came back');
    await user.click(screen.getByRole('button', { name: 'Review refund' }));
    expect(await screen.findByText('Enter a whole number from 0 to 1.')).toBeInTheDocument();
    expect(qty).toHaveAttribute('aria-invalid', 'true');

    await user.clear(qty);
    await user.type(qty, '1');
    expect(screen.getByText('₹333.33')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Review refund' }));
    let dialog = await screen.findByRole('dialog', { name: 'Request a refund of ₹333.33?' });
    await user.click(within(dialog).getByRole('button', { name: 'Request ₹333.33' }));

    dialog = await screen.findByRole('dialog', { name: 'Request a refund of ₹333.34?' });
    expect(
      within(dialog).getByText(
        'The API worked out ₹333.34 for this refund, not ₹333.33. Check the amount and confirm again.',
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Request ₹333.34' }));
    expect(await screen.findByText(/^Refund RFD-261224-00101 for ₹333.34 requested/)).toBeVisible();

    const sent = callsTo('POST', '/admin/refunds');
    expect(sent.map((c) => (c.body as { amount: string }).amount)).toEqual(['333.33', '333.34']);
    expect(sent[1]!.body).toMatchObject({
      items: [{ orderItemId: LINES.partial, quantity: 1, restock: false }],
    });
    // Each confirmation is a new attempt with a key of its own.
    expect(sent[0]!.headers.get('idempotency-key')).not.toBe(
      sent[1]!.headers.get('idempotency-key'),
    );
  });

  it('refunds a cash on delivery order by bank transfer only', async () => {
    signedIn();
    paymentsApi();
    const { user } = renderPaymentPages(`/refunds/new?orderId=${ORDERS.cod}`);
    expect(await screen.findByText(/cash on delivery orders are refunded/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^refund to/i)).not.toBeInTheDocument();
    await fillReason(user);
    await user.click(screen.getByRole('button', { name: 'Review refund' }));
    const dialog = await screen.findByRole('dialog', { name: 'Request a refund of ₹1,499?' });
    expect(
      within(dialog).getByText(
        'After approval, finance pays it by bank transfer and marks it completed.',
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Request ₹1,499' }));
    await screen.findByText(/^Refund RFD-261224-00101 for ₹1,499 requested/);
    expect(callsTo('POST', '/admin/refunds')[0]?.body).toMatchObject({
      method: 'BANK_TRANSFER',
      amount: '1499.00',
    });
  });

  it('says so when nothing is left to refund', async () => {
    signedIn();
    const data = paymentsApi();
    data.payments.find((p) => p.orderId === ORDERS.main)!.status = 'FAILED';
    renderPaymentPages(`/refunds/new?orderId=${ORDERS.main}`);
    expect(
      await screen.findByText('This order has no captured payment, so there is nothing to refund.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Review refund' })).not.toBeInTheDocument();
  });

  it('needs permission to view orders as well', async () => {
    signedIn(catalogManager, ['refunds.view', 'refunds.create']);
    paymentsApi();
    renderPaymentPages(`/refunds/new?orderId=${ORDERS.main}`);
    expect(
      await screen.findByText(/Creating a refund also needs permission to view orders/),
    ).toBeInTheDocument();
  });

  it('is closed to staff without refunds.create', async () => {
    signedIn(catalogManager, ['refunds.view', 'orders.view']);
    paymentsApi();
    renderPaymentPages(`/refunds/new?orderId=${ORDERS.main}`);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      /permission|access/i,
    );
  });
});
