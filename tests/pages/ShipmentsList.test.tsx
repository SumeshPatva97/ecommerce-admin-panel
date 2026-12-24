import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';
import { ORDERS, renderShipmentPages, SHIPMENTS, shipmentsApi } from '../msw/shipmentsApi';

const table = () => screen.findByRole('table', { name: 'Shipments' });

describe('shipments list', () => {
  it('lists shipments newest first with order, courier, AWB and tracking', async () => {
    signedIn();
    shipmentsApi();
    renderShipmentPages('/shipments');
    const rows = within(await table())
      .getAllByRole('row')
      .slice(1);
    expect(rows).toHaveLength(6);
    expect(rows[0]).toHaveTextContent('SHP-261222-00001');
    expect(rows[0]).toHaveTextContent('No AWB yet');
    expect(within(rows[0]!).getByText('Pending')).toBeInTheDocument();
    expect(within(rows[2]!).getByRole('link', { name: 'SHP-261222-00003' })).toHaveAttribute(
      'href',
      `/shipments/${SHIPMENTS.shipped}`,
    );
    expect(within(rows[2]!).getByRole('link', { name: 'ORD-261220-00002' })).toHaveAttribute(
      'href',
      `/orders/${ORDERS.processing}`,
    );
    expect(within(rows[2]!).getByRole('link', { name: 'Track SHP-261222-00003' })).toHaveAttribute(
      'href',
      'https://track.example.com/BD9990001',
    );
    expect(rows[2]).toHaveTextContent('Blue Dart');
    expect(screen.getByText('6 shipments')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Shipments list' })).toBeInTheDocument();
    expect(requests).toContain('/admin/shipments?limit=25&page=1');
  });

  it('searches and filters through the address', async () => {
    signedIn();
    shipmentsApi();
    const { user, location } = renderShipmentPages('/shipments');
    await table();
    const search = screen.getByLabelText('Search');
    await user.type(search, 'B');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('Type at least 2 characters.')).toBeInTheDocument();
    expect(search).toHaveAttribute('aria-invalid', 'true');
    expect(location()).toBe('/shipments');

    await user.type(search, 'D999');
    await user.type(screen.getByLabelText('Courier'), 'blue');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(location()).toBe('/shipments?q=BD999&courier=blue'));
    await waitFor(() =>
      expect(
        within(screen.getByRole('table', { name: 'Shipments' })).getAllByRole('row'),
      ).toHaveLength(2),
    );
    expect(requests).toContain('/admin/shipments?courier=blue&limit=25&page=1&q=BD999');

    await user.selectOptions(screen.getByLabelText('Status'), 'DELIVERED');
    expect(await screen.findByText('No shipments match these filters')).toBeInTheDocument();
    expect(location()).toBe('/shipments?q=BD999&courier=blue&status=DELIVERED');

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(location()).toBe('/shipments'));
    expect(await screen.findByText('6 shipments')).toBeInTheDocument();
    expect(screen.getByLabelText('Search')).toHaveValue('');
  });

  it('shows the shipments of one order', async () => {
    signedIn();
    shipmentsApi();
    const { user, location } = renderShipmentPages(`/shipments?orderId=${ORDERS.processing}`);
    expect(await screen.findByText('1 shipment')).toBeInTheDocument();
    expect(screen.getByText(/Showing the shipments of one order/)).toBeInTheDocument();
    expect(requests).toContain(`/admin/shipments?limit=25&orderId=${ORDERS.processing}&page=1`);
    await user.click(screen.getByRole('button', { name: 'Show all shipments' }));
    await waitFor(() => expect(location()).toBe('/shipments'));
    expect(await screen.findByText('6 shipments')).toBeInTheDocument();
  });

  it('ignores filter values the API would refuse', async () => {
    signedIn();
    shipmentsApi();
    renderShipmentPages('/shipments?status=LOST&from=yesterday&orderId=12&q=x');
    await table();
    expect(requests).toContain('/admin/shipments?limit=25&page=1');
  });

  it('is closed to staff without shipping.view', async () => {
    signedIn(catalogManager, ['orders.view']);
    shipmentsApi();
    renderShipmentPages('/shipments');
    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this page' }),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/shipments'))).toBe(false);
  });
});
