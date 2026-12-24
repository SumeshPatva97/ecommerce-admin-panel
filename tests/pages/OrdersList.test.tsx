import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ORDER_IDS, ordersApi, renderOrderPages } from '../msw/ordersApi';
import { requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

describe('order list', () => {
  it('lists orders 25 a page, newest first, with links to each order', async () => {
    signedIn();
    ordersApi();
    renderOrderPages('/orders');
    const table = await screen.findByRole('table', { name: 'Orders' });
    expect(within(table).getAllByRole('row')).toHaveLength(26);
    expect(screen.getByText('27 orders')).toBeInTheDocument();
    expect(requests).toContain('/admin/orders?limit=25&page=1');
    const first = within(table).getAllByRole('row')[1]!;
    expect(within(first).getByRole('link', { name: 'ORD-261223-00001' })).toHaveAttribute(
      'href',
      `/orders/${ORDER_IDS.confirmed}`,
    );
    expect(within(first).getByText('₹2,499')).toBeInTheDocument();
    expect(within(first).getByText('Meera Iyer')).toBeInTheDocument();
    expect(within(first).getByText('Chennai, TN')).toBeInTheDocument();
    expect(within(first).getByText('Paid')).toBeInTheDocument();
    expect(within(first).getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Next' })).toHaveAttribute('href', '/orders?page=2');
    expect(screen.getByRole('link', { name: 'All' })).toHaveAttribute('aria-current', 'page');
  });

  it('switches quick views and keeps filters in the address', async () => {
    signedIn();
    ordersApi();
    const { user, location } = renderOrderPages('/orders');
    await screen.findByRole('table', { name: 'Orders' });

    await user.click(screen.getByRole('link', { name: 'Cancellation requests' }));
    await waitFor(() => expect(location()).toBe('/orders?status=CANCELLATION_REQUESTED'));
    expect(await screen.findByText('1 order')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cancellation requests' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByLabelText('Status')).toHaveValue('CANCELLATION_REQUESTED');

    await user.click(screen.getByRole('link', { name: 'All' }));
    await waitFor(() => expect(location()).toBe('/orders'));
    await user.selectOptions(screen.getByLabelText('Method'), 'COD');
    await waitFor(() => expect(location()).toBe('/orders?paymentMethod=COD'));
    expect(await screen.findByText('1 order')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Orders' })).toHaveTextContent('Kabir Shah');

    await user.type(screen.getByLabelText('Search'), 'nothing-like-this');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(location()).toBe('/orders?paymentMethod=COD&q=nothing-like-this'));
    expect(await screen.findByText('No orders match these filters')).toBeInTheDocument();
    expect(requests).toContain(
      '/admin/orders?limit=25&page=1&paymentMethod=COD&q=nothing-like-this',
    );

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(location()).toBe('/orders'));
    expect(await screen.findByText('27 orders')).toBeInTheDocument();
    expect(screen.getByLabelText('Search')).toHaveValue('');
  });

  it('checks totals and dates before searching', async () => {
    signedIn();
    ordersApi();
    const { user, location } = renderOrderPages('/orders');
    await screen.findByRole('table', { name: 'Orders' });
    await user.type(screen.getByLabelText('Total from (₹)'), '12,000');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('Enter an amount such as 500 or 499.50.')).toBeInTheDocument();
    expect(screen.getByLabelText('Total from (₹)')).toHaveAttribute('aria-invalid', 'true');
    expect(location()).toBe('/orders');

    await user.clear(screen.getByLabelText('Total from (₹)'));
    await user.type(screen.getByLabelText('Total from (₹)'), '12000');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(location()).toBe('/orders?minTotal=12000'));
    expect(await screen.findByText('1 order')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Orders' })).toHaveTextContent('₹15,999');
  });

  it('reads filters, sort and page from the address and ignores unknown values', async () => {
    signedIn();
    ordersApi();
    renderOrderPages(
      '/orders?status=CONFIRMED,BOGUS,PROCESSING&paymentStatus=NOPE&sort=-grandTotal&from=2026-12-01&minTotal=abc&page=1',
    );
    expect(await screen.findByText('2 orders')).toBeInTheDocument();
    expect(requests).toContain(
      '/admin/orders?from=2026-12-01&limit=25&page=1&sort=-grandTotal&status=CONFIRMED%2CPROCESSING',
    );
    expect(screen.getByLabelText('Status')).toHaveValue('CONFIRMED,PROCESSING');
    expect(screen.getByLabelText('Payment')).toHaveValue('');
    expect(screen.getByLabelText('Sort')).toHaveValue('-grandTotal');
    expect(screen.getByLabelText('Placed from')).toHaveValue('2026-12-01');
    const rows = within(screen.getByRole('table', { name: 'Orders' })).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('ORD-261223-00001');
    expect(rows[2]).toHaveTextContent('ORD-261222-00002');
  });

  it('refuses the page without orders.view', async () => {
    signedIn(catalogManager, ['products.view']);
    ordersApi();
    renderOrderPages('/orders');
    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this page' }),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/orders'))).toBe(false);
  });
});
