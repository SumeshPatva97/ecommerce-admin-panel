import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { istToday, previousMonth, shiftDate } from '@/features/reports';

import { EXPORT_ID, renderReportPages, reportsApi } from '../msw/reportsApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

const today = istToday();
const from30 = shiftDate(today, -29);

/** Catches `saveBlob`: the object URL and the anchor click that starts the download. */
function catchDownloads() {
  const files: string[] = [];
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:report'), revokeObjectURL: vi.fn() }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push(this.download);
  });
  return files;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('report runner', () => {
  it('runs the sales summary for the last 30 days with a chart, table and totals', async () => {
    signedIn();
    reportsApi();
    renderReportPages('/reports/sales');
    const table = await screen.findByRole('table', { name: 'Sales summary' });
    expect(requests).toContain(`/admin/reports/sales?from=${from30}&to=${today}`);
    expect(screen.getByLabelText('From')).toHaveValue(from30);
    expect(screen.getByLabelText('To')).toHaveValue(today);

    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(4);
    expect(rows[1]).toHaveTextContent('1 Dec 2026');
    expect(rows[1]).toHaveTextContent('₹1,10,000');
    expect(rows[3]).toHaveTextContent('Total');
    expect(rows[3]).toHaveTextContent('₹1,38,500.50');
    const chart = screen.getByRole('figure', { name: 'Net sales' });
    expect(within(chart).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText(/2 rows · worked out/)).toBeInTheDocument();
    expect(screen.getByText('Grouped by:').nextSibling).toHaveTextContent('Day');
  });

  it('keeps filters in the address and shows the comparison', async () => {
    signedIn();
    reportsApi();
    const { user, location } = renderReportPages('/reports/sales');
    await screen.findByRole('table', { name: 'Sales summary' });

    await user.clear(screen.getByLabelText('From'));
    await user.type(screen.getByLabelText('From'), '2026-12-01');
    await user.clear(screen.getByLabelText('To'));
    await user.type(screen.getByLabelText('To'), '2026-12-07');
    await user.selectOptions(screen.getByLabelText('Group by'), 'month');
    await user.selectOptions(screen.getByLabelText('Compare with'), 'previous_period');
    await user.selectOptions(screen.getByLabelText('Payment method'), 'COD');
    await user.click(screen.getByRole('button', { name: 'Run report' }));

    await waitFor(() =>
      expect(location()).toBe(
        '/reports/sales?from=2026-12-01&to=2026-12-07&groupBy=month&compare=previous_period&paymentMethod=COD',
      ),
    );
    const comparison = await screen.findByRole('table', {
      name: 'Comparison with the earlier period',
    });
    expect(requests).toContain(
      '/admin/reports/sales?compare=previous_period&from=2026-12-01&groupBy=month&paymentMethod=COD&to=2026-12-07',
    );
    expect(comparison).toHaveTextContent('Net sales₹95,000+45.79%');
    const summary = screen.getByText(/^1 Dec 2026 – 7 Dec 2026 \(India time\)/);
    expect(summary).toHaveTextContent('Group by: Month');
    expect(summary).toHaveTextContent('Compare with: Previous period');
    expect(summary).toHaveTextContent('Payment method: Cash on delivery');

    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    await waitFor(() => expect(location()).toBe('/reports/sales'));
    expect(screen.getByLabelText('Group by')).toHaveValue('');
  });

  it('checks the dates before asking the API', async () => {
    signedIn();
    reportsApi();
    const { user, location } = renderReportPages('/reports/sales');
    await screen.findByRole('table', { name: 'Sales summary' });
    await user.clear(screen.getByLabelText('From'));
    await user.type(screen.getByLabelText('From'), '2026-12-10');
    await user.clear(screen.getByLabelText('To'));
    await user.type(screen.getByLabelText('To'), '2026-12-01');
    await user.click(screen.getByRole('button', { name: 'Run report' }));
    expect(
      await screen.findByText('The end date must be on or after the start date.'),
    ).toBeInTheDocument();
    expect(location()).toBe('/reports/sales');

    await user.clear(screen.getByLabelText('From'));
    await user.type(screen.getByLabelText('From'), '2023-01-01');
    await user.clear(screen.getByLabelText('To'));
    await user.type(screen.getByLabelText('To'), '2026-12-01');
    await user.click(screen.getByRole('button', { name: 'Run report' }));
    expect(
      await screen.findByText('Pick at most 1096 days. Use export for a longer range.'),
    ).toBeInTheDocument();
  });

  it('pages through the order register and shows customer data as the API masks it', async () => {
    signedIn(catalogManager, ['reports.view']);
    reportsApi();
    const { user } = renderReportPages('/reports/orders?from=2026-12-01&to=2026-12-24');
    const table = await screen.findByRole('table', { name: 'Order register' });
    expect(within(table).getAllByRole('row')).toHaveLength(27);
    expect(screen.getByText(/27 rows/)).toBeInTheDocument();
    expect(within(table).getAllByText('m***@example.com')).toHaveLength(25);
    expect(within(table).getAllByText('Delivered').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('link', { name: 'Next' }));
    await waitFor(() =>
      expect(requests).toContain('/admin/reports/orders?from=2026-12-01&page=2&to=2026-12-24'),
    );
    await waitFor(() =>
      expect(
        within(screen.getByRole('table', { name: 'Order register' })).getAllByRole('row'),
      ).toHaveLength(4),
    );
  });

  it('downloads a CSV export with the API file name and the same filters', async () => {
    signedIn();
    reportsApi();
    const files = catchDownloads();
    const { user } = renderReportPages('/reports/sales?from=2026-12-01&to=2026-12-07&groupBy=week');
    await screen.findByRole('table', { name: 'Sales summary' });
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByText('The CSV file is downloading.')).toBeInTheDocument();
    expect(files).toEqual(['sales_2026-12-01_2026-12-07.csv']);
    expect(callsTo('POST', '/admin/reports/sales/export')[0]?.body).toEqual({
      format: 'csv',
      filters: { from: '2026-12-01', to: '2026-12-07', groupBy: 'week' },
    });
  });

  it('shows why an export was refused', async () => {
    signedIn();
    reportsApi();
    const { user } = renderReportPages('/reports/sales');
    await screen.findByRole('table', { name: 'Sales summary' });
    await user.click(screen.getByRole('button', { name: 'Export PDF' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many rows for a PDF (at most 5,000). Use CSV or Excel, or narrow the filters.',
    );
  });

  it('follows a large export on its status page', async () => {
    signedIn();
    reportsApi({ jobStates: ['QUEUED', 'COMPLETED'] });
    const { user, location } = renderReportPages('/reports/orders?from=2026-01-01&to=2026-12-24');
    await screen.findByRole('table', { name: 'Order register' });
    await user.click(screen.getByRole('button', { name: 'Export Excel' }));
    expect(await screen.findByText(/The export has 48,211 rows/)).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'See the export status' }));
    await waitFor(() => expect(location()).toBe(`/reports/exports/${EXPORT_ID}`));
    const card = await screen.findByRole('region', { name: 'Order register' });
    expect(within(card).getByText('Waiting')).toBeInTheDocument();
    expect(within(card).getByText('Excel')).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Check now' }));
    expect(await within(card).findByText('Ready')).toBeInTheDocument();
    expect(
      within(card).getByText('The server has not given a download link for this file yet.'),
    ).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Check now' })).not.toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Back to the report' })).toHaveAttribute(
      'href',
      '/reports/orders',
    );
  });

  it('says an export someone else started is not found', async () => {
    signedIn();
    reportsApi();
    renderReportPages('/reports/exports/70000000-0000-4000-8000-000000000999');
    expect(await screen.findByRole('heading', { name: 'Export not found' })).toBeInTheDocument();
  });

  it('asks for the password before exporting customer data', async () => {
    signedIn();
    reportsApi();
    const files = catchDownloads();
    const { user } = renderReportPages('/reports/top-customers?from=2026-12-01&to=2026-12-24');
    const table = await screen.findByRole('table', { name: 'Top customers' });
    expect(within(table).queryByText('Customer ID')).not.toBeInTheDocument();
    expect(within(table).getByText('Meera Iyer')).toBeInTheDocument();
    expect(screen.getByText(/export asks for your password again/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    await screen.findByRole('dialog', { name: 'Confirm it is you' });
    await user.type(screen.getByLabelText(/^password/i), 'right one');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('The CSV file is downloading.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/reports/top-customers/export')).toHaveLength(2);
    expect(files).toEqual(['top-customers_2026-12-01_2026-12-24.csv']);
  });

  it('prints without export rights, but offers no export', async () => {
    signedIn(catalogManager, ['reports.view', 'payments.view']);
    reportsApi();
    const print = vi.fn();
    vi.stubGlobal('print', print);
    const { user } = renderReportPages('/reports/payments');
    const table = await screen.findByRole('table', { name: 'Payments' });
    expect(within(table).queryByText('Payment ID')).not.toBeInTheDocument();
    expect(within(table).getByText('********Ab12Cd')).toBeInTheDocument();
    expect(within(table).getByText('Partially refunded')).toBeInTheDocument();
    expect(screen.getByText('Success rate').nextSibling).toHaveTextContent('100.00%');
    expect(screen.queryByRole('button', { name: /^Export/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Print' }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('runs a GST report for the previous month with its notes and checks', async () => {
    signedIn();
    reportsApi();
    const { user, location } = renderReportPages('/reports/gst-summary');
    const table = await screen.findByRole('table', { name: 'GST summary' });
    expect(requests).toContain(`/admin/reports/gst-summary?period=${previousMonth(today)}`);
    expect(screen.getByLabelText('Return month')).toHaveValue(previousMonth(today));
    expect(within(table).getByText('−₹1,000')).toBeInTheDocument();
    expect(within(table).getByText('Credit notes')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Notes' })).toHaveTextContent(
      'GST report columns are illustrative pending CA review.',
    );
    expect(screen.getByText('Totals match the invoice records.')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Document series' })).toHaveTextContent(
      'Tax invoiceINV/2627/000001INV/2627/00001212',
    );

    await user.clear(screen.getByLabelText('Return month'));
    await user.type(screen.getByLabelText('HSN code'), '71');
    await user.click(screen.getByRole('button', { name: 'Run report' }));
    expect(
      await screen.findByText('Pick a month, or both a start and an end date.'),
    ).toBeInTheDocument();
    expect(location()).toBe('/reports/gst-summary');
  });

  it('shows a current-state report without dates', async () => {
    signedIn();
    reportsApi();
    const { user, location } = renderReportPages('/reports/low-stock');
    const table = await screen.findByRole('table', { name: 'Low stock' });
    expect(requests).toContain('/admin/reports/low-stock');
    expect(screen.queryByLabelText('From')).not.toBeInTheDocument();
    expect(within(table).getByText('JH-001-GLD')).toBeInTheDocument();
    expect(screen.getByText(/^Current stock/)).toBeInTheDocument();

    const box = screen.getByLabelText('Include out-of-stock variants');
    expect(box).toBeChecked();
    await user.click(box);
    await user.click(screen.getByRole('button', { name: 'Run report' }));
    await waitFor(() => expect(location()).toBe('/reports/low-stock?includeOutOfStock=false'));
    await waitFor(() =>
      expect(requests).toContain('/admin/reports/low-stock?includeOutOfStock=false'),
    );
  });
});
