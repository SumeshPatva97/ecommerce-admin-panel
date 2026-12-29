import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ORDER_IDS, ordersApi, renderOrderPages, requireReauthOnce } from '../msw/ordersApi';
import { API, callsTo, http, HttpResponse, requests, server } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

type User = ReturnType<typeof renderOrderPages>['user'];

const actions = () => screen.findByRole('region', { name: 'Order actions' });

async function confirmPassword(user: User) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

describe('order detail', () => {
  it('shows the order with its items, totals, customer and history', async () => {
    signedIn();
    ordersApi();
    renderOrderPages(`/orders/${ORDER_IDS.shipped}`, { listSearch: 'status=SHIPPED' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'ORD-261219-00006' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Orders' })).toHaveAttribute(
      'href',
      '/orders?status=SHIPPED',
    );
    const items = screen.getByRole('table', { name: 'Order items' });
    expect(within(items).getByText('Kundan Pearl Jhumkas')).toBeInTheDocument();
    expect(within(items).getByText('SKU KPJ-001-GLD · HSN 7117')).toBeInTheDocument();
    expect(within(items).getAllByText('₹1,249.50')).toHaveLength(4);
    const totals = screen.getByRole('region', { name: 'Totals' });
    expect(within(totals).getByText('IGST')).toBeInTheDocument();
    expect(within(totals).queryByText('CGST')).not.toBeInTheDocument();
    expect(within(totals).getByText('Grand total').nextElementSibling).toHaveTextContent('₹15,999');
    const customer = screen.getByRole('region', { name: 'Customer' });
    expect(within(customer).getByText('meera@example.com')).toBeInTheDocument();
    const addresses = screen.getByRole('region', { name: 'Addresses' });
    expect(within(addresses).getAllByText('Tamil Nadu 600001')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Track SHP-00006' })).toHaveAttribute(
      'href',
      'https://track.example.com/AWB999',
    );
    expect(screen.getByRole('region', { name: 'Timeline' })).toHaveTextContent(
      'Confirmed (from Awaiting payment)',
    );
    expect(screen.getByRole('link', { name: 'Audit trail' })).toHaveAttribute(
      'href',
      `/audit-logs?entityType=Order&entityId=${ORDER_IDS.shipped}`,
    );
    // Shipped → only Out for delivery; a shipped order cannot be cancelled.
    const bar = await actions();
    expect(
      within(bar)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Mark out for delivery']);
  });

  it('moves the order on with a note and shows the new status', async () => {
    signedIn();
    ordersApi();
    const { user } = renderOrderPages(`/orders/${ORDER_IDS.confirmed}`);
    const bar = await actions();
    expect(within(bar).getByRole('button', { name: 'Cancel order' })).toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: 'Mark processing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mark processing?' });
    await user.type(within(dialog).getByLabelText(/^note/i), 'Packing tomorrow');
    await user.click(within(dialog).getByRole('button', { name: 'Mark processing' }));
    expect(await screen.findByText('Order marked processing.')).toBeInTheDocument();
    expect(callsTo('POST', `/admin/orders/${ORDER_IDS.confirmed}/status`)[0]?.body).toEqual({
      status: 'PROCESSING',
      note: 'Packing tomorrow',
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const header = screen.getByRole('banner');
    expect(within(header).getByText('Processing')).toBeInTheDocument();
    expect(
      await within(await actions()).findByRole('button', { name: 'Mark packed' }),
    ).toBeVisible();
    expect(screen.getByRole('region', { name: 'Timeline' })).toHaveTextContent('Packing tomorrow');
  });

  it('marks a packed order shipped with its shipment, and blocks it without an AWB', async () => {
    signedIn();
    ordersApi();
    const { user } = renderOrderPages(`/orders/${ORDER_IDS.packed}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Mark shipped' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mark shipped?' });
    expect(within(dialog).getByText('The tax invoice is issued now.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Mark shipped' }));
    expect(await screen.findByText('Order marked shipped.')).toBeInTheDocument();
    expect(callsTo('POST', `/admin/orders/${ORDER_IDS.packed}/status`)[0]?.body).toEqual({
      status: 'SHIPPED',
      shipmentId: '45000000-0000-4000-8000-000000000003',
    });
    expect(await screen.findByRole('button', { name: 'Download invoice' })).toBeInTheDocument();
  });

  it('does not offer shipping before a shipment has an AWB', async () => {
    signedIn();
    ordersApi();
    renderOrderPages(`/orders/${ORDER_IDS.packedNoAwb}`);
    const button = within(await actions()).getByRole('button', { name: 'Mark shipped' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(
      'To mark it shipped, the order first needs a shipment with an AWB number.',
    );
    // The way out: create a shipment, and open the existing ones.
    expect(await screen.findByRole('link', { name: 'Create shipment' })).toHaveAttribute(
      'href',
      `/shipments/new?orderId=${ORDER_IDS.packedNoAwb}`,
    );
    expect(screen.getByRole('link', { name: /^SHP-/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/shipments\/[0-9a-f-]{36}$/),
    );
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href') ?? '');
    expect(hrefs.some((h) => /^\/customers\/[0-9a-f-]{36}$/.test(h))).toBe(true);
    expect(hrefs.some((h) => /^\/payments\/[0-9a-f-]{36}$/.test(h))).toBe(true);
  });

  it('links shipments and the customer only with their permissions', async () => {
    signedIn(catalogManager, ['orders.view']);
    ordersApi();
    renderOrderPages(`/orders/${ORDER_IDS.packedNoAwb}`);
    await screen.findByRole('heading', { name: 'Shipments' });
    expect(screen.queryByRole('link', { name: 'Create shipment' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^SHP-/ })).not.toBeInTheDocument();
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href') ?? '');
    expect(hrefs.some((h) => h.startsWith('/customers/'))).toBe(false);
    expect(hrefs.some((h) => h.startsWith('/payments/') || h.startsWith('/refunds'))).toBe(false);
  });

  it('cancels with a reason and a comment, and reports the refund', async () => {
    signedIn();
    ordersApi();
    const { user } = renderOrderPages(`/orders/${ORDER_IDS.confirmed}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Cancel order' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancel order ORD-261223-00001?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    expect(await within(dialog).findByText('Choose a reason.')).toBeInTheDocument();
    expect(within(dialog).getByText('Write a short comment.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^comment/i)).toHaveAttribute('aria-invalid', 'true');
    expect(callsTo('POST', `/admin/orders/${ORDER_IDS.confirmed}/cancel`)).toHaveLength(0);

    await user.selectOptions(within(dialog).getByLabelText(/^reason/i), 'OUT_OF_STOCK');
    await user.type(within(dialog).getByLabelText(/^comment/i), 'Last piece was damaged');
    await user.selectOptions(within(dialog).getByLabelText(/^refund to/i), 'BANK_TRANSFER');
    await user.click(within(dialog).getByLabelText('Tell the customer'));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    expect(
      await screen.findByText(
        'Order cancelled. Stock was restored. Refund RF-2627-000001 for ₹2,499 created (requested).',
      ),
    ).toBeInTheDocument();
    expect(callsTo('POST', `/admin/orders/${ORDER_IDS.confirmed}/cancel`)[0]?.body).toEqual({
      reasonCode: 'OUT_OF_STOCK',
      comment: 'Last piece was damaged',
      refund: { initiate: true, method: 'BANK_TRANSFER' },
      restock: true,
      notifyCustomer: false,
    });
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Order actions' })).not.toBeInTheDocument(),
    );
    expect(within(screen.getByRole('banner')).getByText('Cancelled')).toBeInTheDocument();
  });

  it('approves or rejects a cancellation request', async () => {
    signedIn();
    ordersApi();
    const { user } = renderOrderPages(`/orders/${ORDER_IDS.requested}`);
    const bar = await actions();
    expect(screen.getByText(/The customer asked to cancel this order/)).toBeInTheDocument();
    // A pending request is decided here, never moved on with a status button.
    expect(
      within(bar)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Approve cancellation', 'Reject cancellation']);
    await user.click(within(bar).getByRole('button', { name: 'Reject cancellation' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reject the cancellation?' });
    await user.click(within(dialog).getByRole('button', { name: 'Reject request' }));
    expect(await within(dialog).findByText(/Give a reason/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Reason'), 'Already handed to the courier');
    await user.click(within(dialog).getByRole('button', { name: 'Reject request' }));
    expect(await screen.findByText('Cancellation request rejected.')).toBeInTheDocument();
    expect(
      callsTo('POST', `/admin/orders/${ORDER_IDS.requested}/cancellation/reject`)[0]?.body,
    ).toEqual({ reason: 'Already handed to the courier' });
    expect(within(screen.getByRole('banner')).getByText('Processing')).toBeInTheDocument();
  });

  it('approves a cancellation request with a refund', async () => {
    signedIn();
    ordersApi();
    const { user } = renderOrderPages(`/orders/${ORDER_IDS.requested}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Approve cancellation' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve the cancellation?' });
    expect(within(dialog).getByLabelText('Create a refund')).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Approve cancellation' }));
    expect(await screen.findByText(/^Order cancelled\. Stock was restored\./)).toBeInTheDocument();
    expect(
      callsTo('POST', `/admin/orders/${ORDER_IDS.requested}/cancellation/approve`)[0]?.body,
    ).toEqual({ refund: { initiate: true } });
    expect(await screen.findByText('RF-2627-000001')).toBeInTheDocument();
  });

  it('asks for the password again when the API wants it, then changes the status', async () => {
    signedIn();
    ordersApi();
    requireReauthOnce();
    const { user } = renderOrderPages(`/orders/${ORDER_IDS.processing}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Mark packed' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mark packed?' });
    await user.click(within(dialog).getByRole('button', { name: 'Mark packed' }));
    await confirmPassword(user);
    expect(await screen.findByText('Order marked packed.')).toBeInTheDocument();
    expect(callsTo('POST', `/admin/orders/${ORDER_IDS.processing}/status`)).toHaveLength(2);
    expect(callsTo('POST', '/admin/auth/reauth')).toHaveLength(1);
  });

  it.each([
    {
      why: 'an item is in no shipment',
      button: 'Mark shipped',
      path: 'status',
      detail: { field: 'status', code: 'ITEMS_NOT_IN_SHIPMENT' },
      message: 'Some items are not in a shipment yet. Create a shipment for them first.',
    },
    {
      why: 'a parcel has already left',
      button: 'Cancel order',
      path: 'cancel',
      detail: { field: 'status', meta: { currentStatus: 'PACKED', allowedFrom: [] } },
      message: 'Part of this order has already shipped.',
    },
  ])('shows the reason of the API when $why', async ({ button, path, detail, message }) => {
    signedIn();
    ordersApi();
    server.use(
      http.post(`${API}/admin/orders/:orderId/${path}`, () =>
        HttpResponse.json(
          {
            success: false,
            error: {
              code: 'INVALID_STATE_TRANSITION',
              message,
              details: [{ ...detail, message }],
            },
            requestId: 'req-conflict',
          },
          { status: 409 },
        ),
      ),
    );
    const { user } = renderOrderPages(`/orders/${ORDER_IDS.packed}`);
    await user.click(within(await actions()).getByRole('button', { name: button }));
    const dialog = await screen.findByRole('dialog');
    if (path === 'cancel') {
      await user.selectOptions(within(dialog).getByLabelText(/^reason/i), 'OUT_OF_STOCK');
      await user.type(within(dialog).getByLabelText(/^comment/i), 'Not possible');
    }
    await user.click(within(dialog).getByRole('button', { name: button }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText(/changed meanwhile/)).not.toBeInTheDocument();
  });

  it('reloads the order when someone changed it meanwhile', async () => {
    signedIn();
    const orders = ordersApi();
    const { user } = renderOrderPages(`/orders/${ORDER_IDS.confirmed}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Mark processing' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mark processing?' });
    orders.find((o) => o.id === ORDER_IDS.confirmed)!.status = 'CANCELLED';
    await user.click(within(dialog).getByRole('button', { name: 'Mark processing' }));
    expect(await screen.findByText(/This order changed meanwhile/)).toBeInTheDocument();
    await waitFor(() =>
      expect(within(screen.getByRole('banner')).getByText('Cancelled')).toBeInTheDocument(),
    );
    expect(screen.queryByRole('region', { name: 'Order actions' })).not.toBeInTheDocument();
  });

  it('adds an internal note', async () => {
    signedIn();
    ordersApi();
    const { user } = renderOrderPages(`/orders/${ORDER_IDS.delivered}`);
    const notes = await screen.findByRole('region', { name: 'Internal notes' });
    await user.click(within(notes).getByRole('button', { name: 'Add note' }));
    expect(await within(notes).findByText('Write the note first.')).toBeInTheDocument();
    await user.type(within(notes).getByLabelText(/^new note/i), 'Customer called about gift wrap');
    await user.click(within(notes).getByRole('button', { name: 'Add note' }));
    expect(await within(notes).findByText('Note added.')).toBeInTheDocument();
    expect(callsTo('POST', `/admin/orders/${ORDER_IDS.delivered}/notes`)[0]?.body).toEqual({
      note: 'Customer called about gift wrap',
      visibility: 'INTERNAL',
    });
    expect(await within(notes).findByText('Customer called about gift wrap')).toBeInTheDocument();
    expect(within(notes).getByLabelText(/^new note/i)).toHaveValue('');
  });

  it('downloads the invoice PDF', async () => {
    signedIn();
    ordersApi();
    const created = vi.fn(() => 'blob:invoice');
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
    const { user } = renderOrderPages(`/orders/${ORDER_IDS.shipped}`);
    const invoices = await screen.findByRole('region', { name: 'Invoices' });
    await user.click(within(invoices).getByRole('button', { name: 'Download INV/2627/000001' }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(downloaded).toBe('INV-2627-000001.pdf');
    expect(requests).toContain(
      `/admin/orders/${ORDER_IDS.shipped}/invoice?invoiceNumber=INV%2F2627%2F000001&type=TAX_INVOICE`,
    );
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it('shows no changes to a staff member with view rights only', async () => {
    signedIn(catalogManager, ['orders.view']);
    ordersApi();
    renderOrderPages(`/orders/${ORDER_IDS.confirmed}`);
    await screen.findByRole('heading', { level: 1, name: 'ORD-261223-00001' });
    expect(screen.queryByRole('region', { name: 'Order actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add note' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Audit trail' })).not.toBeInTheDocument();
  });

  it('needs orders.approve as well to cancel', async () => {
    signedIn(catalogManager, ['orders.view', 'orders.update']);
    ordersApi();
    renderOrderPages(`/orders/${ORDER_IDS.confirmed}`);
    const bar = await actions();
    expect(within(bar).getByRole('button', { name: 'Mark processing' })).toBeInTheDocument();
    expect(within(bar).queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument();
  });

  it('shows the not-found page for an unknown order', async () => {
    signedIn();
    ordersApi();
    renderOrderPages('/orders/99999999-0000-4000-8000-000000000000');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/not found/i);
  });
});
