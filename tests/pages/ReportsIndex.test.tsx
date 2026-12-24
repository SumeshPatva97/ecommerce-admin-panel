import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderReportPages, reportsApi } from '../msw/reportsApi';
import { requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

describe('reports index', () => {
  it('lists all 20 reports in their groups for a Superadmin', async () => {
    signedIn();
    reportsApi();
    renderReportPages('/reports');
    expect(await screen.findByRole('heading', { level: 1, name: 'Reports' })).toBeInTheDocument();
    const groups = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(groups).toEqual([
      'Sales',
      'Products',
      'Inventory',
      'Customers',
      'Marketing',
      'GST',
      'Payments',
    ]);
    expect(screen.getAllByRole('listitem')).toHaveLength(20);
    const gst = screen.getByRole('region', { name: 'GST' });
    expect(within(gst).getByRole('link', { name: 'GST HSN summary' })).toHaveAttribute(
      'href',
      '/reports/gst-hsn',
    );
  });

  it('shows only reports whose domain permission the staff member holds', async () => {
    signedIn(catalogManager, ['reports.view', 'inventory.view']);
    reportsApi();
    renderReportPages('/reports');
    await screen.findByRole('heading', { level: 1, name: 'Reports' });
    const groups = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(groups).toEqual(['Sales', 'Products', 'Inventory', 'Marketing']);
    expect(screen.queryByRole('link', { name: 'GST summary' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Top customers' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Payments' })).not.toBeInTheDocument();
  });

  it('says which permission a report needs and does not ask the API for it', async () => {
    signedIn(catalogManager, ['reports.view']);
    reportsApi();
    renderReportPages('/reports/gst-summary');
    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this report' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/GST summary also needs: tax\.view/)).toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/reports/'))).toBe(false);
  });

  it('refuses the whole module without reports.view', async () => {
    signedIn(catalogManager, ['orders.view']);
    reportsApi();
    renderReportPages('/reports');
    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this page' }),
    ).toBeInTheDocument();
  });

  it('shows "Page not found" for an unknown report', async () => {
    signedIn();
    reportsApi();
    renderReportPages('/reports/no-such-report');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/reports/'))).toBe(false);
  });
});
