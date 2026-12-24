import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CUSTOMER_IDS, customersApi, renderCustomerPages } from '../msw/customersApi';
import { requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

describe('customer list', () => {
  it('lists customers 25 a page, newest first, with links to each customer', async () => {
    signedIn();
    customersApi();
    renderCustomerPages('/customers');
    const table = await screen.findByRole('table', { name: 'Customers' });
    expect(within(table).getAllByRole('row')).toHaveLength(26);
    expect(screen.getByText('27 customers')).toBeInTheDocument();
    expect(requests).toContain('/admin/customers?limit=25&page=1');
    const first = within(table).getAllByRole('row')[1]!;
    expect(within(first).getByRole('link', { name: 'Meera Iyer' })).toHaveAttribute(
      'href',
      `/customers/${CUSTOMER_IDS.meera}`,
    );
    expect(within(first).getByText('meera@example.com')).toBeInTheDocument();
    expect(within(first).getByText('+919876543210')).toBeInTheDocument();
    expect(within(first).getByText('Active')).toBeInTheDocument();
    expect(within(first).getByText('₹18,498')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Next' })).toHaveAttribute('href', '/customers?page=2');
    // Narrow screens get the same customers as cards.
    const cards = screen.getByRole('list', { name: 'Customers list' });
    expect(within(cards).getAllByRole('listitem')).toHaveLength(25);
  });

  it('filters by status and search, keeps them in the address and clears them', async () => {
    signedIn();
    customersApi();
    const { user, location } = renderCustomerPages('/customers');
    await screen.findByRole('table', { name: 'Customers' });

    await user.selectOptions(screen.getByLabelText('Status'), 'SUSPENDED');
    await waitFor(() => expect(location()).toBe('/customers?status=SUSPENDED'));
    expect(await screen.findByText('1 customer')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Customers' })).toHaveTextContent('Kabir Shah');

    await user.type(screen.getByLabelText('Search'), 'nisha');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(location()).toBe('/customers?status=SUSPENDED&q=nisha'));
    expect(await screen.findByText('No customers match these filters')).toBeInTheDocument();
    expect(requests).toContain('/admin/customers?limit=25&page=1&q=nisha&status=SUSPENDED');

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(location()).toBe('/customers'));
    expect(await screen.findByText('27 customers')).toBeInTheDocument();
    expect(screen.getByLabelText('Search')).toHaveValue('');
  });

  it('checks the order count and dates before searching', async () => {
    signedIn();
    customersApi();
    const { user, location } = renderCustomerPages('/customers');
    await screen.findByRole('table', { name: 'Customers' });

    await user.type(screen.getByLabelText('At least (orders)'), 'two');
    await user.type(screen.getByLabelText('Registered from'), '2026-12-20');
    await user.type(screen.getByLabelText('Registered to'), '2026-12-10');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('Enter a whole number such as 2.')).toBeInTheDocument();
    expect(screen.getByLabelText('At least (orders)')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Registered to')).toHaveAccessibleDescription(
      'The end date is before the start date.',
    );
    expect(location()).toBe('/customers');

    await user.clear(screen.getByLabelText('At least (orders)'));
    await user.type(screen.getByLabelText('At least (orders)'), '3');
    await user.clear(screen.getByLabelText('Registered from'));
    await user.clear(screen.getByLabelText('Registered to'));
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(location()).toBe('/customers?minOrders=3'));
    expect(await screen.findByText('1 customer')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Customers' })).toHaveTextContent('Kabir Shah');
  });

  it('reads filters, sort and page from the address and ignores unknown values', async () => {
    signedIn();
    customersApi();
    renderCustomerPages(
      '/customers?status=BOGUS&sort=-totalSpent&minOrders=abc&from=2026-12-28&page=1',
    );
    expect(await screen.findByText('2 customers')).toBeInTheDocument();
    expect(requests).toContain('/admin/customers?from=2026-12-28&limit=25&page=1&sort=-totalSpent');
    expect(screen.getByLabelText('Status')).toHaveValue('');
    expect(screen.getByLabelText('Sort')).toHaveValue('-totalSpent');
    expect(screen.getByLabelText('Registered from')).toHaveValue('2026-12-28');
    const rows = within(screen.getByRole('table', { name: 'Customers' })).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Kabir Shah');
    expect(rows[2]).toHaveTextContent('Meera Iyer');
  });

  it('refuses the page without customers.view', async () => {
    signedIn(catalogManager, ['products.view']);
    customersApi();
    renderCustomerPages('/customers');
    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this page' }),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/customers'))).toBe(false);
  });
});
