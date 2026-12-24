import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  ORDERS,
  PAYMENTS,
  paymentsApi,
  REFUNDS,
  renderPaymentPages,
  requireRefundReauthOnce,
} from '../msw/paymentsApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

type User = ReturnType<typeof renderPaymentPages>['user'];

const actions = () => screen.findByRole('region', { name: 'Refund actions' });
const banner = () => screen.getByRole('banner');

async function confirmPassword(user: User) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

describe('refund detail', () => {
  it('shows the refund with its amounts, items, order and timeline', async () => {
    signedIn();
    paymentsApi();
    renderPaymentPages(`/refunds/${REFUNDS.requested}`, { listSearch: 'status=REQUESTED' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'RFD-261211-00001' }),
    ).toBeInTheDocument();
    expect(within(banner()).getByText('Requested')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Refunds' })).toHaveAttribute(
      'href',
      '/refunds?status=REQUESTED',
    );
    const summary = screen.getByRole('region', { name: 'Refund' });
    expect(within(summary).getByText('₹1,299')).toBeInTheDocument();
    expect(within(summary).getByText('Original payment method')).toBeInTheDocument();
    expect(within(summary).getByRole('link', { name: 'ORD-261218-00004' })).toHaveAttribute(
      'href',
      `/orders/${ORDERS.other}`,
    );
    expect(within(summary).getByRole('link', { name: 'View payment' })).toHaveAttribute(
      'href',
      `/payments/${PAYMENTS.mismatch}`,
    );
    expect(within(summary).getByText('Item damaged')).toBeInTheDocument();
    expect(within(summary).getByText('Stone missing on arrival')).toBeInTheDocument();
    const items = screen.getByRole('table', { name: 'Refunded items' });
    expect(within(items).getByText('Kundan Pearl Jhumkas')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Audit trail' })).toHaveAttribute(
      'href',
      `/audit-logs?entityType=Refund&entityId=${REFUNDS.requested}`,
    );
    const bar = await actions();
    expect(
      within(bar)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Approve refund', 'Reject refund']);
  });

  it('approves after the password is confirmed again, repeating with the same key', async () => {
    signedIn();
    paymentsApi();
    requireRefundReauthOnce();
    const { user } = renderPaymentPages(`/refunds/${REFUNDS.requested}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Approve refund' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve refund of ₹1,299?' });
    expect(
      within(dialog).getByText(
        "₹1,299 is sent back to the customer's original payment method now. This cannot be undone.",
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Approve ₹1,299' }));
    await confirmPassword(user);
    expect(
      await screen.findByText(
        'Refund RFD-261211-00001 approved. It is with the payment gateway now.',
      ),
    ).toBeInTheDocument();
    const approveCalls = callsTo('POST', `/admin/refunds/${REFUNDS.requested}/approve`);
    expect(approveCalls).toHaveLength(2);
    const firstKey = approveCalls[0]!.headers.get('idempotency-key');
    expect(firstKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(approveCalls[1]!.headers.get('idempotency-key')).toBe(firstKey);
    expect(approveCalls[1]!.body).toEqual({});
    expect(callsTo('POST', '/admin/auth/reauth')).toHaveLength(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(banner()).getByText('Processing')).toBeInTheDocument();
    // With the gateway now: only a manual close stays (after the gateway confirms it).
    expect(
      within(await actions())
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Mark completed']);
  });

  it('does not offer approval to the person who requested the refund', async () => {
    signedIn(catalogManager, ['refunds.view', 'refunds.approve']);
    paymentsApi({ actor: { id: catalogManager.id, isSuperadmin: false } });
    renderPaymentPages(`/refunds/${REFUNDS.byManager}`);
    const bar = await actions();
    expect(within(bar).queryByRole('button', { name: 'Approve refund' })).not.toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: 'Reject refund' })).toBeInTheDocument();
    expect(
      within(bar).getByText('You requested this refund, so another person must approve it.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Refund' })).toHaveTextContent('Staff (you)');
  });

  it('asks a Superadmin for a justification to approve their own request', async () => {
    signedIn();
    paymentsApi();
    const { user } = renderPaymentPages(`/refunds/${REFUNDS.bySuperadmin}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Approve refund' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve refund of ₹250?' });
    await user.click(within(dialog).getByRole('button', { name: 'Approve ₹250' }));
    expect(
      await within(dialog).findByText('Write why you approve your own request.'),
    ).toBeInTheDocument();
    expect(callsTo('POST', `/admin/refunds/${REFUNDS.bySuperadmin}/approve`)).toHaveLength(0);
    await user.type(within(dialog).getByLabelText(/^justification/i), 'Owner asked by phone');
    await user.click(within(dialog).getByRole('button', { name: 'Approve ₹250' }));
    expect(await screen.findByText(/^Refund RFD-261213-00003 approved\./)).toBeInTheDocument();
    expect(callsTo('POST', `/admin/refunds/${REFUNDS.bySuperadmin}/approve`)[0]?.body).toEqual({
      note: 'Owner asked by phone',
    });
  });

  it('rejects with a reason', async () => {
    signedIn();
    paymentsApi();
    const { user } = renderPaymentPages(`/refunds/${REFUNDS.requested}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Reject refund' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reject refund of ₹1,299?' });
    expect(
      within(dialog).getByText('The customer gets a message with your reason.'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reject refund' }));
    expect(await within(dialog).findByText(/Give a reason/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Reason'), 'Item was used');
    await user.click(within(dialog).getByRole('button', { name: 'Reject refund' }));
    expect(await screen.findByText('Refund RFD-261211-00001 rejected.')).toBeInTheDocument();
    expect(callsTo('POST', `/admin/refunds/${REFUNDS.requested}/reject`)[0]?.body).toEqual({
      reason: 'Item was used',
    });
    expect(within(banner()).getByText('Rejected')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Refund' })).toHaveTextContent('Item was used');
  });

  it('retries a failed refund and counts the retries', async () => {
    signedIn();
    paymentsApi();
    const { user } = renderPaymentPages(`/refunds/${REFUNDS.failed}`);
    expect(await screen.findByText('Gateway timeout')).toBeInTheDocument();
    await user.click(within(await actions()).getByRole('button', { name: 'Retry refund' }));
    const dialog = await screen.findByRole('dialog', { name: 'Retry refund of ₹300?' });
    expect(within(dialog).getByText('This is retry 2 of 5.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Retry refund' }));
    expect(
      await screen.findByText(
        'Refund RFD-261214-00004 retried. It is with the payment gateway now.',
      ),
    ).toBeInTheDocument();
    const retry = callsTo('POST', `/admin/refunds/${REFUNDS.failed}/retry`);
    expect(retry).toHaveLength(1);
    expect(retry[0]!.headers.get('idempotency-key')).not.toBeNull();
    expect(screen.getByRole('region', { name: 'Refund' })).toHaveTextContent('2 of 5');
  });

  it('stops offering retries after five', async () => {
    signedIn();
    paymentsApi();
    renderPaymentPages(`/refunds/${REFUNDS.exhausted}`);
    const bar = await actions();
    expect(within(bar).queryByRole('button')).not.toBeInTheDocument();
    expect(
      within(bar).getByText('This refund was retried 5 times. Escalate it to finance.'),
    ).toBeInTheDocument();
  });

  it('marks a bank transfer completed with the UTR and time, and downloads the credit note', async () => {
    signedIn();
    paymentsApi();
    const created = vi.fn(() => 'blob:credit-note');
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: created, revokeObjectURL: vi.fn() }),
    );
    let downloaded = '';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloaded = this.download;
    });
    const { user } = renderPaymentPages(`/refunds/${REFUNDS.approvedBank}`);
    const note = await screen.findByRole('region', { name: 'Credit note' });
    await user.click(within(note).getByRole('button', { name: 'Download CN/2627/000006' }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(downloaded).toBe('CN-2627-000006.pdf');
    expect(requests).toContain(
      `/admin/orders/${ORDERS.other}/invoice?invoiceNumber=CN%2F2627%2F000006&type=CREDIT_NOTE`,
    );
    click.mockRestore();
    vi.unstubAllGlobals();

    await user.click(within(await actions()).getByRole('button', { name: 'Mark completed' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mark refund of ₹199 completed?' });
    await user.click(within(dialog).getByRole('button', { name: 'Mark completed' }));
    expect(
      await within(dialog).findByText('Enter the UTR or payout reference.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Enter when the money was sent.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^UTR or payout reference/), 'UTR000123456');
    fireEvent.change(within(dialog).getByLabelText(/^Sent at/), {
      target: { value: '2024-06-01T10:30' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Mark completed' }));
    expect(
      await screen.findByText('Refund RFD-261216-00006 marked completed.'),
    ).toBeInTheDocument();
    const complete = callsTo('POST', `/admin/refunds/${REFUNDS.approvedBank}/complete`);
    expect(complete[0]?.body).toEqual({
      utr: 'UTR000123456',
      transferredAt: '2024-06-01T10:30:00+05:30',
    });
    expect(complete[0]!.headers.get('idempotency-key')).not.toBeNull();
    expect(within(banner()).getByText('Completed')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Refund' })).toHaveTextContent('UTR000123456');
  });

  it('warns before closing a gateway refund by hand', async () => {
    signedIn();
    paymentsApi();
    const { user } = renderPaymentPages(`/refunds/${REFUNDS.gatewayProcessing}`);
    expect(await screen.findByText(/The payment gateway has this refund/)).toBeInTheDocument();
    await user.click(within(await actions()).getByRole('button', { name: 'Mark completed' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mark refund of ₹120 completed?' });
    expect(
      within(dialog).getByText(
        'Do this only after the payment gateway confirms the refund was paid. Nothing is sent from here.',
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Go back' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('reloads the refund when someone changed it meanwhile', async () => {
    signedIn();
    const data = paymentsApi();
    const { user } = renderPaymentPages(`/refunds/${REFUNDS.requested}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Approve refund' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve refund of ₹1,299?' });
    data.refunds.find((r) => r.id === REFUNDS.requested)!.status = 'REJECTED';
    await user.click(within(dialog).getByRole('button', { name: 'Approve ₹1,299' }));
    expect(await screen.findByText(/This refund changed meanwhile/)).toBeInTheDocument();
    await waitFor(() => expect(within(banner()).getByText('Rejected')).toBeInTheDocument());
    expect(screen.queryByRole('region', { name: 'Refund actions' })).not.toBeInTheDocument();
  });

  it('shows no changes to a staff member with view rights only', async () => {
    signedIn(catalogManager, ['refunds.view']);
    paymentsApi();
    renderPaymentPages(`/refunds/${REFUNDS.approvedBank}`);
    await screen.findByRole('heading', { level: 1, name: 'RFD-261216-00006' });
    expect(screen.queryByRole('region', { name: 'Refund actions' })).not.toBeInTheDocument();
    const note = screen.getByRole('region', { name: 'Credit note' });
    expect(within(note).getByText('CN/2627/000006')).toBeInTheDocument();
    expect(within(note).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Audit trail' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View payment' })).not.toBeInTheDocument();
  });

  it('shows the not-found page for an unknown refund', async () => {
    signedIn();
    paymentsApi();
    renderPaymentPages('/refunds/99999999-0000-4000-8000-000000000000');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/not found/i);
  });
});
