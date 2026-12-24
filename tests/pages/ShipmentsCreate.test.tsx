import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { callsTo } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';
import { LINES, ORDERS, renderShipmentPages, shipmentsApi } from '../msw/shipmentsApi';

const leftColumn = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[2]?.textContent);

describe('create shipment', () => {
  it('ships everything left of a packed order and opens the new shipment', async () => {
    signedIn();
    shipmentsApi();
    const { user, location } = renderShipmentPages(`/shipments/new?orderId=${ORDERS.packed}`);
    const items = await screen.findByRole('table', { name: 'Items to ship' });
    // The cancelled shipment holds no units.
    expect(leftColumn(items)).toEqual(['1', '2']);
    const summary = screen.getByRole('region', { name: 'Order' });
    expect(within(summary).getByRole('link', { name: 'ORD-261220-00001' })).toHaveAttribute(
      'href',
      `/orders/${ORDERS.packed}`,
    );
    expect(screen.getByText('Tamil Nadu 600001')).toBeInTheDocument();
    expect(screen.getByLabelText('Everything not yet in a shipment')).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Create shipment' }));
    expect(
      await screen.findByText('Enter the courier name (2–30 characters).'),
    ).toBeInTheDocument();
    expect(screen.getByText('Enter the weight in grams, from 1 to 100000.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/shipments')).toHaveLength(0);

    await user.type(screen.getByLabelText(/^courier/i), 'Delhivery');
    await user.type(screen.getByLabelText(/^awb number/i), 'dl5550001');
    await user.type(screen.getByLabelText(/^weight/i), '450');
    await user.type(screen.getByLabelText(/^length/i), '20');
    await user.click(screen.getByRole('button', { name: 'Create shipment' }));
    expect(await screen.findAllByText('Enter centimetres above 0, up to 500.')).toHaveLength(2);
    await user.type(screen.getByLabelText(/^width/i), '15');
    await user.type(screen.getByLabelText(/^height/i), '7.5');
    await user.click(screen.getByRole('button', { name: 'Create shipment' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'SHP-261224-00101' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Shipment SHP-261224-00101 created.')).toBeInTheDocument();
    expect(location()).toMatch(/^\/shipments\/52000000-/);
    expect(callsTo('POST', '/admin/shipments')).toHaveLength(1);
    expect(callsTo('POST', '/admin/shipments')[0]?.body).toEqual({
      orderId: ORDERS.packed,
      createWithProvider: false,
      courier: 'Delhivery',
      awb: 'DL5550001',
      packageWeightGrams: 450,
      dimensionsCm: { l: 20, w: 15, h: 7.5 },
    });
    expect(within(screen.getByRole('banner')).getByText('Ready to ship')).toBeInTheDocument();
  });

  it('ships part of a processing order', async () => {
    signedIn();
    shipmentsApi();
    const { user } = renderShipmentPages(`/shipments/new?orderId=${ORDERS.processing}`);
    const items = await screen.findByRole('table', { name: 'Items to ship' });
    // One of two units of the first line has shipped already.
    expect(leftColumn(items)).toEqual(['1', '1']);
    expect(screen.queryByLabelText('Everything not yet in a shipment')).toBeNull();
    expect(screen.getByLabelText('Only the items I choose (split shipment)')).toBeChecked();
    await user.type(screen.getByLabelText(/^courier/i), 'Blue Dart');
    await user.type(screen.getByLabelText(/^weight/i), '200');
    await user.click(screen.getByRole('button', { name: 'Create shipment' }));
    expect(await screen.findByText('Choose at least one item to ship.')).toBeInTheDocument();

    const jhumkas = screen.getByLabelText('Ship now: Kundan Pearl Jhumkas Gold');
    await user.type(jhumkas, '2');
    await user.click(screen.getByRole('button', { name: 'Create shipment' }));
    expect(await screen.findByText('Enter 0 to 1.')).toBeInTheDocument();
    expect(jhumkas).toHaveAttribute('aria-invalid', 'true');
    await user.clear(jhumkas);
    await user.type(jhumkas, '1');
    await user.click(screen.getByRole('button', { name: 'Create shipment' }));
    expect(await screen.findByText('Shipment SHP-261224-00101 created.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/shipments')[0]?.body).toEqual({
      orderId: ORDERS.processing,
      items: [{ orderItemId: LINES.processingJhumkas, quantity: 1 }],
      createWithProvider: false,
      courier: 'Blue Dart',
      packageWeightGrams: 200,
    });
    expect(within(screen.getByRole('banner')).getByText('Pending')).toBeInTheDocument();
  });

  it('shows a quantity the API refuses at its line', async () => {
    signedIn();
    const { shipments } = shipmentsApi();
    const { user } = renderShipmentPages(`/shipments/new?orderId=${ORDERS.processing}`);
    await screen.findByRole('table', { name: 'Items to ship' });
    // Someone shipped the last unit after the page loaded.
    shipments
      .find((s) => s.order.id === ORDERS.processing)!
      .items.push({
        orderItemId: LINES.processingNecklace,
        productName: 'Temple Necklace',
        variantName: null,
        sku: 'TN-1',
        quantity: 1,
      });
    await user.type(screen.getByLabelText('Ship now: Temple Necklace'), '1');
    await user.type(screen.getByLabelText(/^courier/i), 'Blue Dart');
    await user.type(screen.getByLabelText(/^weight/i), '200');
    await user.click(screen.getByRole('button', { name: 'Create shipment' }));
    expect(await screen.findByText('Only 0 unit(s) are left to ship.')).toBeInTheDocument();
    expect(screen.getByLabelText('Ship now: Temple Necklace')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('books with the shipping partner without a courier or AWB', async () => {
    signedIn();
    shipmentsApi();
    const { user } = renderShipmentPages(`/shipments/new?orderId=${ORDERS.packed}`);
    await screen.findByRole('table', { name: 'Items to ship' });
    await user.click(screen.getByLabelText(/^Book with the shipping partner/));
    expect(screen.queryByLabelText(/^courier/i)).toBeNull();
    expect(screen.queryByLabelText(/^awb number/i)).toBeNull();
    await user.type(screen.getByLabelText(/^weight/i), '300');
    await user.click(screen.getByRole('button', { name: 'Create shipment' }));
    expect(await screen.findByText('Shipment SHP-261224-00101 created.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/shipments')[0]?.body).toEqual({
      orderId: ORDERS.packed,
      createWithProvider: true,
      packageWeightGrams: 300,
    });
    expect(screen.getByRole('region', { name: 'Shipment details' })).toHaveTextContent(
      'Through the mock partner',
    );
  });

  it('shows an AWB the API refuses at the AWB field', async () => {
    signedIn();
    shipmentsApi();
    const { user } = renderShipmentPages(`/shipments/new?orderId=${ORDERS.packed}`);
    await screen.findByRole('table', { name: 'Items to ship' });
    await user.type(screen.getByLabelText(/^courier/i), 'Delhivery');
    await user.type(screen.getByLabelText(/^awb number/i), 'AWB123456');
    await user.type(screen.getByLabelText(/^weight/i), '300');
    await user.click(screen.getByRole('button', { name: 'Create shipment' }));
    expect(
      await screen.findByText('This AWB is already used by another shipment of the same courier.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^awb number/i)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Create shipment' })).toBeEnabled();
  });

  it('explains when the order cannot ship or has nothing left', async () => {
    signedIn();
    shipmentsApi();
    const first = renderShipmentPages(`/shipments/new?orderId=${ORDERS.confirmed}`);
    expect(
      await screen.findByText(/Order ORD-261220-00003 is confirmed\. Shipments can be created/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create shipment' })).toBeNull();
    first.unmount();

    renderShipmentPages(`/shipments/new?orderId=${ORDERS.allShipped}`);
    expect(
      await screen.findByText(/Every item of this order is already in a shipment\./),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create shipment' })).toBeNull();
  });

  it('asks for an order when none is given', async () => {
    signedIn();
    shipmentsApi();
    renderShipmentPages('/shipments/new');
    expect(await screen.findByRole('heading', { name: 'Choose an order first' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Packed orders' })).toHaveAttribute(
      'href',
      '/orders?status=PACKED',
    );
  });

  it('needs shipping.create', async () => {
    signedIn(catalogManager, ['shipping.view']);
    shipmentsApi();
    renderShipmentPages(`/shipments/new?orderId=${ORDERS.packed}`);
    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this page' }),
    ).toBeInTheDocument();
  });

  it('needs orders.view as well to read the order', async () => {
    signedIn(catalogManager, ['shipping.view', 'shipping.create']);
    shipmentsApi();
    renderShipmentPages(`/shipments/new?orderId=${ORDERS.packed}`);
    expect(
      await screen.findByText(/Creating a shipment needs access to orders as well/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create shipment' })).toBeNull();
  });
});
