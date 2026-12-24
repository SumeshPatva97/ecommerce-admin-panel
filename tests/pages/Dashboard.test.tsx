import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { istToday, shiftDate } from '@/features/reports';

import { ordersOnlySummary, renderReportPages, reportsApi } from '../msw/reportsApi';
import { requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

describe('dashboard', () => {
  it('greets the staff member and shows every widget the API sent', async () => {
    signedIn();
    reportsApi();
    renderReportPages('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome, Asha' }),
    ).toBeInTheDocument();
    const figures = await screen.findByRole('region', { name: 'Key figures' });
    expect(requests).toContain('/admin/dashboard/summary');

    expect(within(figures).getByText('Net sales')).toBeInTheDocument();
    expect(within(figures).getByText('₹1,76,400.50')).toBeInTheDocument();
    expect(within(figures).getByText('+12.36% vs 17 Dec 2026')).toBeInTheDocument();
    expect(within(figures).getByText('−4.69% vs 23 Dec 2026')).toBeInTheDocument();
    expect(within(figures).getByText('95.00%')).toBeInTheDocument();
    expect(within(figures).getByText('380 paid · 20 failed')).toBeInTheDocument();

    const attention = screen.getByRole('region', { name: 'Needs attention' });
    expect(within(attention).getByRole('link', { name: /Cancellation requests/ })).toHaveAttribute(
      'href',
      '/orders?status=CANCELLATION_REQUESTED',
    );
    expect(within(attention).getByRole('link', { name: /Refunds to approve/ })).toHaveAttribute(
      'href',
      '/refunds?status=REQUESTED',
    );
    expect(
      within(attention).getByRole('link', { name: /Low-stock variants\s*14/ }),
    ).toHaveAttribute('href', '/inventory/low-stock');

    const byStatus = screen.getByRole('figure', { name: 'Orders placed, 24 Dec 2026' });
    const statusLinks = within(byStatus).getAllByRole('link');
    expect(statusLinks.map((link) => link.textContent)).toEqual([
      'Confirmed',
      'Packed',
      'Shipped',
      'Cancellation requested',
    ]);
    expect(statusLinks[0]).toHaveAttribute('href', '/orders?status=CONFIRMED');
    expect(within(byStatus).getByText('18')).toBeInTheDocument();

    const trend = screen.getByRole('figure', { name: /Net sales per day/ });
    expect(trend).toHaveTextContent('Best day 23 Dec 2026 with ₹1,90,000.');
    expect(within(trend).getByRole('table', { name: 'Net sales per day' })).toHaveTextContent(
      '₹1,76,400.50 · 61 orders',
    );

    const top = screen.getByRole('figure', { name: 'Units sold' });
    expect(top).toHaveTextContent('Meera Kundan Jhumka23 units · ₹33,155');
    expect(screen.getByRole('link', { name: 'Open reports' })).toHaveAttribute('href', '/reports');
  });

  it('changes the period through the address', async () => {
    signedIn();
    reportsApi();
    const { user, location } = renderReportPages('/');
    await screen.findByRole('region', { name: 'Key figures' });
    expect(screen.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true');

    const today = istToday();
    const from = shiftDate(today, -6);
    await user.click(screen.getByRole('button', { name: 'Last 7 days' }));
    await waitFor(() => expect(location()).toBe(`/?from=${from}&to=${today}`));
    await waitFor(() =>
      expect(requests).toContain(`/admin/dashboard/summary?from=${from}&to=${today}`),
    );
    expect(screen.getByRole('button', { name: 'Last 7 days' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByLabelText('From')).toHaveValue(from);

    await user.clear(screen.getByLabelText('From'));
    await user.type(screen.getByLabelText('From'), shiftDate(today, 1));
    await user.click(screen.getByRole('button', { name: 'Show' }));
    expect(
      await screen.findByText('The end date must be on or after the start date.'),
    ).toBeInTheDocument();
    expect(location()).toBe(`/?from=${from}&to=${today}`);

    await user.click(screen.getByRole('button', { name: 'Today' }));
    await waitFor(() => expect(location()).toBe('/'));
  });

  it('shows only the widgets of the modules the staff member may view', async () => {
    signedIn(catalogManager, ['dashboard.view', 'orders.view']);
    reportsApi({ summary: ordersOnlySummary });
    renderReportPages('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome, Ravi' }),
    ).toBeInTheDocument();
    const figures = await screen.findByRole('region', { name: 'Key figures' });
    expect(within(figures).getByText('Orders')).toBeInTheDocument();
    expect(screen.queryByText('Net sales')).not.toBeInTheDocument();
    expect(screen.queryByText('Payment success, 7 days')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Top products, last 7 days' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Refunds to approve/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open reports' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Orders to process/ })).toHaveTextContent('32');
  });

  it('offers a retry when the summary cannot be loaded', async () => {
    signedIn();
    reportsApi({ summaryStatus: 500 });
    renderReportPages('/');
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load the dashboard.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
