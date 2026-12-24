import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { callsTo } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';
import {
  ORDERS,
  renderShipmentPages,
  requireShipmentReauthOnce,
  SHIPMENTS,
  shipmentsApi,
} from '../msw/shipmentsApi';

type User = ReturnType<typeof renderShipmentPages>['user'];

const actions = () => screen.findByRole('region', { name: 'Shipment actions' });
const buttonsOf = (region: HTMLElement) =>
  within(region)
    .getAllByRole('button')
    .map((b) => b.textContent);

async function confirmPassword(user: User) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

describe('shipment detail', () => {
  it('shows the shipment with its order, items and tracking, newest event first', async () => {
    signedIn();
    shipmentsApi();
    renderShipmentPages(`/shipments/${SHIPMENTS.shipped}`, { listSearch: 'status=SHIPPED' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'SHP-261222-00003' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shipments' })).toHaveAttribute(
      'href',
      '/shipments?status=SHIPPED',
    );
    expect(within(screen.getByRole('banner')).getByText('Shipped')).toBeInTheDocument();
    const details = screen.getByRole('region', { name: 'Shipment details' });
    expect(within(details).getByRole('link', { name: 'ORD-261220-00002' })).toHaveAttribute(
      'href',
      `/orders/${ORDERS.processing}`,
    );
    expect(details).toHaveTextContent('Blue Dart');
    expect(details).toHaveTextContent('BD9990001');
    expect(within(details).getByRole('link', { name: 'Track SHP-261222-00003' })).toHaveAttribute(
      'href',
      'https://track.example.com/BD9990001',
    );
    const items = screen.getByRole('table', { name: 'Shipment items' });
    expect(within(items).getByText('Kundan Pearl Jhumkas')).toBeInTheDocument();
    const events = within(screen.getByRole('list', { name: 'Tracking events' })).getAllByRole(
      'listitem',
    );
    expect(events[0]).toHaveTextContent('Picked up by courier');
    expect(events[0]).toHaveTextContent('Chennai hub · Courier update · Courier code PICKED_UP');
    expect(events[1]).toHaveTextContent('Packed and labelled');
    expect(screen.getByRole('link', { name: 'Audit trail' })).toHaveAttribute(
      'href',
      `/audit-logs?entityType=Shipment&entityId=${SHIPMENTS.shipped}`,
    );
    // After dispatch: no courier change and no cancel.
    expect(buttonsOf(await actions())).toEqual(['Change status', 'Add tracking event']);
  });

  it('holds back shipping until an AWB is added, then becomes ready to ship', async () => {
    signedIn();
    shipmentsApi();
    const { user } = renderShipmentPages(`/shipments/${SHIPMENTS.pending}`);
    const bar = await actions();
    expect(buttonsOf(bar)).toEqual([
      'Change status',
      'Add tracking event',
      'Add AWB',
      'Cancel shipment',
    ]);
    expect(within(bar).getByRole('button', { name: 'Add AWB' })).toHaveAccessibleDescription(
      'Add the AWB number before marking it shipped.',
    );
    await user.click(within(bar).getByRole('button', { name: 'Change status' }));
    let dialog = await screen.findByRole('dialog', { name: /Change the status/ });
    // Only Ready to ship: Shipped needs an AWB first.
    expect(
      within(within(dialog).getByLabelText(/^new status/i))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Ready to ship']);
    await user.click(within(dialog).getByRole('button', { name: 'Go back' }));

    await user.click(within(bar).getByRole('button', { name: 'Add AWB' }));
    dialog = await screen.findByRole('dialog', { name: 'Courier and AWB of SHP-261222-00001' });
    expect(within(dialog).getByLabelText(/^courier/i)).toHaveValue('Delhivery');
    await user.type(within(dialog).getByLabelText(/^awb number/i), 'ab 12');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('Use 6–30 letters or digits, no spaces.'),
    ).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText(/^awb number/i));
    await user.type(within(dialog).getByLabelText(/^awb number/i), 'dl7788990');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('Courier and AWB saved. The shipment is now ready to ship.'),
    ).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/shipments/${SHIPMENTS.pending}`)[0]?.body).toEqual({
      awb: 'DL7788990',
    });
    expect(within(screen.getByRole('banner')).getByText('Ready to ship')).toBeInTheDocument();
    expect(screen.queryByText('Add the AWB number before marking it shipped.')).toBeNull();
  });

  it('shows the API error when the AWB is already used', async () => {
    signedIn();
    shipmentsApi();
    const { user } = renderShipmentPages(`/shipments/${SHIPMENTS.pending}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Add AWB' }));
    const dialog = await screen.findByRole('dialog', { name: /Courier and AWB/ });
    await user.type(within(dialog).getByLabelText(/^awb number/i), 'AWB123456');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText(
        'This AWB is already used by another shipment of the same courier.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^awb number/i)).toHaveAttribute('aria-invalid', 'true');
  });

  it('marks a ready shipment shipped with a note', async () => {
    signedIn();
    shipmentsApi();
    const { user } = renderShipmentPages(`/shipments/${SHIPMENTS.ready}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Change status' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Change the status of SHP-261222-00002?',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Change status' }));
    expect(await within(dialog).findByText('Choose a status.')).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/^new status/i), 'SHIPPED');
    expect(
      within(dialog).getByText(
        'Its items count as shipped and the customer gets a message with tracking details.',
      ),
    ).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^note/i), 'Handed over at 4 pm');
    await user.click(within(dialog).getByRole('button', { name: 'Change status' }));
    expect(await screen.findByText('Shipment marked shipped.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/shipments/${SHIPMENTS.ready}`)[0]?.body).toEqual({
      status: 'SHIPPED',
      note: 'Handed over at 4 pm',
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByText('Shipped')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Tracking events' })).toHaveTextContent(
      'Handed over at 4 pm',
    );
    expect(buttonsOf(await actions())).toEqual(['Change status', 'Add tracking event']);
  });

  it('cancels a shipment with a reason', async () => {
    signedIn();
    shipmentsApi();
    const { user } = renderShipmentPages(`/shipments/${SHIPMENTS.ready}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Cancel shipment' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancel SHP-261222-00002?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel shipment' }));
    expect(await within(dialog).findByText(/Give a reason/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Reason'), 'Customer changed the address');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel shipment' }));
    expect(await screen.findByText('Shipment cancelled.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/shipments/${SHIPMENTS.ready}`)).toHaveLength(1);
    expect(callsTo('PATCH', `/admin/shipments/${SHIPMENTS.ready}`)[0]?.body).toEqual({
      status: 'CANCELLED',
      note: 'Customer changed the address',
    });
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Shipment actions' })).not.toBeInTheDocument(),
    );
    expect(within(screen.getByRole('banner')).getByText('Cancelled')).toBeInTheDocument();
  });

  it('adds a manual tracking event that moves the shipment on', async () => {
    signedIn();
    shipmentsApi();
    const { user } = renderShipmentPages(`/shipments/${SHIPMENTS.shipped}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Add tracking event' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Add a tracking event to SHP-261222-00003',
    });
    const status = within(dialog).getByLabelText(/^status/i);
    expect(status).toHaveValue('SHIPPED');
    expect(within(status).getAllByRole('option')[0]).toHaveTextContent('Shipped (current)');
    expect(within(status).queryByRole('option', { name: 'Cancelled' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Add event' }));
    expect(await within(dialog).findByText('Say what happened.')).toBeInTheDocument();

    await user.selectOptions(status, 'IN_TRANSIT');
    await user.type(within(dialog).getByLabelText(/^what happened/i), 'Reached Bengaluru hub');
    await user.type(within(dialog).getByLabelText(/^location/i), 'Bengaluru');
    fireEvent.change(within(dialog).getByLabelText(/^when/i), {
      target: { value: '2026-12-23T10:15' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Add event' }));
    expect(
      await screen.findByText('Tracking event added. The shipment is now in transit.'),
    ).toBeInTheDocument();
    expect(
      callsTo('POST', `/admin/shipments/${SHIPMENTS.shipped}/tracking-events`)[0]?.body,
    ).toEqual({
      status: 'IN_TRANSIT',
      location: 'Bengaluru',
      description: 'Reached Bengaluru hub',
      occurredAt: new Date('2026-12-23T10:15').toISOString(),
    });
    const events = within(screen.getByRole('list', { name: 'Tracking events' })).getAllByRole(
      'listitem',
    );
    expect(events[0]).toHaveTextContent('Reached Bengaluru hub');
    expect(within(screen.getByRole('banner')).getByText('In transit')).toBeInTheDocument();
  });

  it('asks for the password again when the API wants it, then changes the status', async () => {
    signedIn();
    shipmentsApi();
    requireShipmentReauthOnce();
    const { user } = renderShipmentPages(`/shipments/${SHIPMENTS.ready}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Change status' }));
    const dialog = await screen.findByRole('dialog', { name: /Change the status/ });
    await user.selectOptions(within(dialog).getByLabelText(/^new status/i), 'DELIVERED');
    await user.click(within(dialog).getByRole('button', { name: 'Change status' }));
    await confirmPassword(user);
    expect(await screen.findByText('Shipment marked delivered.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/shipments/${SHIPMENTS.ready}`)).toHaveLength(2);
    expect(callsTo('POST', '/admin/auth/reauth')).toHaveLength(1);
  });

  it('reloads the shipment when someone changed it meanwhile', async () => {
    signedIn();
    const { shipments } = shipmentsApi();
    const { user } = renderShipmentPages(`/shipments/${SHIPMENTS.ready}`);
    await user.click(within(await actions()).getByRole('button', { name: 'Change status' }));
    const dialog = await screen.findByRole('dialog', { name: /Change the status/ });
    await user.selectOptions(within(dialog).getByLabelText(/^new status/i), 'SHIPPED');
    shipments.find((s) => s.id === SHIPMENTS.ready)!.status = 'CANCELLED';
    await user.click(within(dialog).getByRole('button', { name: 'Change status' }));
    expect(await screen.findByText(/This shipment changed meanwhile/)).toBeInTheDocument();
    await waitFor(() =>
      expect(within(screen.getByRole('banner')).getByText('Cancelled')).toBeInTheDocument(),
    );
    expect(screen.queryByRole('region', { name: 'Shipment actions' })).not.toBeInTheDocument();
  });

  it('offers nothing for a delivered shipment', async () => {
    signedIn();
    shipmentsApi();
    renderShipmentPages(`/shipments/${SHIPMENTS.delivered}`);
    await screen.findByRole('heading', { level: 1, name: 'SHP-261222-00005' });
    expect(screen.getByText('No tracking events yet.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Shipment actions' })).not.toBeInTheDocument();
  });

  it('shows no changes to a staff member with view rights only', async () => {
    signedIn(catalogManager, ['shipping.view']);
    shipmentsApi();
    renderShipmentPages(`/shipments/${SHIPMENTS.ready}`);
    await screen.findByRole('heading', { level: 1, name: 'SHP-261222-00002' });
    expect(screen.queryByRole('region', { name: 'Shipment actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Audit trail' })).not.toBeInTheDocument();
  });

  it('shows the not-found page for an unknown shipment', async () => {
    signedIn();
    shipmentsApi();
    renderShipmentPages('/shipments/99999999-0000-4000-8000-000000000000');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/not found/i);
  });
});
