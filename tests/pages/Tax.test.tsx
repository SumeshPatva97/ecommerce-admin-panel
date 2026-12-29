import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';

import { AppProviders } from '@/app/App';
import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { GstSettingsPage } from '@/routes/pages/settings/GstSettingsPage';
import { HsnCodesPage } from '@/routes/pages/settings/HsnCodesPage';
import { TaxAssignmentsPage } from '@/routes/pages/settings/TaxAssignmentsPage';
import { TaxRatesPage } from '@/routes/pages/settings/TaxRatesPage';

import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';
import {
  ASSIGNMENT_IDS,
  BAD_CHECKSUM_GSTIN,
  HSN_ID,
  PRODUCT_ID,
  RATE_IDS,
  requireReauthOnce,
  taxApi,
} from '../msw/settingsApi';

/** The GST & tax routes as the app will wire them (all behind `tax.view`), without the shell. */
const routes: RouteObject[] = [
  {
    Component: RequireStaffAuth,
    children: [
      {
        element: <RequirePermission perm="tax.view" />,
        children: [
          { path: 'tax/rates', Component: TaxRatesPage },
          { path: 'tax/hsn-codes', Component: HsnCodesPage },
          { path: 'tax/assignments', Component: TaxAssignmentsPage },
          { path: 'tax/settings', Component: GstSettingsPage },
        ],
      },
    ],
  },
];

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders queryClient={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  const location = () => `${router.state.location.pathname}${router.state.location.search}`;
  return { user: userEvent.setup(), location };
}

type User = ReturnType<typeof userEvent.setup>;

async function confirmPassword(user: User) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

describe('tax rates', () => {
  it('lists rates with their split, keeps filters in the address and offers the four tabs', async () => {
    signedIn();
    taxApi();
    const { user, location } = renderAt('/tax/rates');
    const table = await screen.findByRole('table', { name: 'Tax rates' });
    expect(within(table).getByText('GST 3%')).toBeInTheDocument();
    expect(within(table).getByText(/CGST 1.5% \+ SGST 1.5%/)).toBeInTheDocument();
    expect(within(table).getByText('Inactive')).toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: 'Sections' });
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((l) => l.getAttribute('href')),
    ).toEqual(['/tax/rates', '/tax/hsn-codes', '/tax/assignments', '/tax/settings']);

    await user.selectOptions(screen.getByLabelText('Status'), 'INACTIVE');
    await waitFor(() => expect(location()).toBe('/tax/rates?status=INACTIVE'));
    await waitFor(() => expect(screen.queryByText('GST 3%')).not.toBeInTheDocument());
    expect(requests).toContain('/admin/tax/rates?limit=25&page=1&status=INACTIVE');
  });

  it('creates a rate after the password check', async () => {
    signedIn();
    taxApi();
    requireReauthOnce();
    const { user } = renderAt('/tax/rates');
    await user.click(await screen.findByRole('button', { name: 'New rate' }));
    const form = screen.getByRole('region', { name: 'New tax rate' });
    await user.type(within(form).getByLabelText(/^name/i), 'GST 18%');
    await user.type(within(form).getByLabelText(/^rate/i), '2.25');
    await user.click(within(form).getByRole('button', { name: 'Create rate' }));
    expect(
      await within(form).findByText('Half of the rate must have at most 2 decimals.'),
    ).toBeInTheDocument();
    expect(callsTo('POST', '/admin/tax/rates')).toHaveLength(0);

    await user.clear(within(form).getByLabelText(/^rate/i));
    await user.type(within(form).getByLabelText(/^rate/i), '18');
    await user.click(within(form).getByRole('button', { name: 'Create rate' }));
    await confirmPassword(user);
    expect(await screen.findByText('GST 18% created.')).toBeInTheDocument();
    const posts = callsTo('POST', '/admin/tax/rates');
    expect(posts).toHaveLength(2);
    expect(posts[1]?.body).toEqual({ name: 'GST 18%', ratePercent: '18.00', status: 'ACTIVE' });
    expect(await screen.findByText('GST 18%')).toBeInTheDocument();
  });

  it('shows why a rate in use cannot change or be deleted', async () => {
    signedIn();
    taxApi();
    const { user } = renderAt('/tax/rates');
    await user.click(await screen.findByRole('button', { name: 'Edit GST 3%' }));
    const form = screen.getByRole('region', { name: 'Edit GST 3%' });
    await user.clear(within(form).getByLabelText(/^rate/i));
    await user.type(within(form).getByLabelText(/^rate/i), '4');
    await user.click(within(form).getByRole('button', { name: 'Save rate' }));
    expect(
      await within(form).findByText(/this rate is in use; create a new rate/i),
    ).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/tax/rates/${RATE_IDS.gst3}`)[0]?.body).toEqual({
      ratePercent: '4.00',
    });
    await user.click(within(form).getByRole('button', { name: 'Cancel' }));

    await user.click(screen.getByRole('button', { name: 'Delete GST 3%' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete the rate GST 3%?' });
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Delete rate' }));
    expect(
      await within(dialog).findByText('This rate is in use and cannot be deleted.'),
    ).toBeInTheDocument();
  });

  it('hides changes from staff who may only view', async () => {
    signedIn(catalogManager, ['tax.view']);
    taxApi();
    renderAt('/tax/rates');
    await screen.findByRole('table', { name: 'Tax rates' });
    expect(screen.queryByRole('button', { name: 'New rate' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^delete/i })).not.toBeInTheDocument();
  });

  it('refuses the tax pages without tax.view', async () => {
    signedIn(catalogManager, ['dashboard.view']);
    taxApi();
    renderAt('/tax/settings');
    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this page' }),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/tax'))).toBe(false);
  });
});

describe('HSN codes', () => {
  it('creates a code with a default rate', async () => {
    signedIn();
    taxApi();
    const { user } = renderAt('/tax/hsn-codes');
    const table = await screen.findByRole('table', { name: 'HSN codes' });
    expect(within(table).getByText('GST 3% (3%)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'New HSN code' }));
    const form = screen.getByRole('region', { name: 'New HSN code' });
    await user.type(within(form).getByLabelText(/^hsn code/i), '71');
    await user.click(within(form).getByRole('button', { name: 'Create HSN code' }));
    expect(await within(form).findByText('HSN code must be 4–8 digits.')).toBeInTheDocument();

    await user.type(within(form).getByLabelText(/^hsn code/i), '13');
    await user.type(within(form).getByLabelText(/description/i), 'Gold jewellery');
    await within(form).findByRole('option', { name: 'GST 5% (5%)' });
    await user.selectOptions(within(form).getByLabelText(/default rate/i), RATE_IDS.gst5);
    await user.click(within(form).getByRole('button', { name: 'Create HSN code' }));
    expect(await screen.findByText('HSN 7113 created.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/tax/hsn-codes')[0]?.body).toEqual({
      hsnCode: '7113',
      description: 'Gold jewellery',
      defaultTaxRateId: RATE_IDS.gst5,
    });
  });

  it('clears the default rate of a code', async () => {
    signedIn();
    taxApi();
    const { user } = renderAt('/tax/hsn-codes');
    await user.click(await screen.findByRole('button', { name: 'Edit HSN 7117' }));
    const form = screen.getByRole('region', { name: 'Edit HSN 7117' });
    expect(within(form).getByLabelText(/default rate/i)).toHaveValue(RATE_IDS.gst3);
    await user.selectOptions(within(form).getByLabelText(/default rate/i), '');
    await user.click(within(form).getByRole('button', { name: 'Save HSN code' }));
    expect(await screen.findByText('HSN 7117 saved.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/tax/hsn-codes/${HSN_ID}`)[0]?.body).toEqual({
      defaultTaxRateId: null,
    });
  });
});

describe('tax assignments', () => {
  it('shows what is in effect and what is scheduled', async () => {
    signedIn();
    taxApi();
    const { user, location } = renderAt('/tax/assignments');
    const table = await screen.findByRole('table', { name: 'Tax assignments' });
    const rows = within(table).getAllByRole('row');
    expect(within(rows[1]!).getByText('Necklaces')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('In effect')).toBeInTheDocument();
    expect(within(rows[1]!).queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
    expect(within(rows[2]!).getByText('Scheduled')).toBeInTheDocument();
    expect(
      within(rows[2]!).getByRole('button', { name: 'Delete assignment for Kundan choker' }),
    ).toBeInTheDocument();

    expect(screen.getByRole('option', { name: 'Categories' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Applies to'), 'PRODUCT');
    await user.click(screen.getByRole('button', { name: 'Apply filters' }));
    await waitFor(() => expect(location()).toBe('/tax/assignments?targetType=PRODUCT'));
    await waitFor(() => expect(screen.queryByText('Necklaces')).not.toBeInTheDocument());
  });

  it('creates a product assignment from the picker', async () => {
    signedIn();
    taxApi();
    requireReauthOnce();
    const { user } = renderAt('/tax/assignments');
    await user.click(await screen.findByRole('button', { name: 'New assignment' }));
    const form = await screen.findByRole('region', { name: 'New assignment' });
    await user.type(within(form).getByLabelText(/find a product/i), 'kundan');
    await user.click(within(form).getByRole('button', { name: 'Find' }));
    await within(form).findByRole('option', { name: 'Kundan choker' });
    await user.selectOptions(within(form).getByLabelText(/^product/i), PRODUCT_ID);
    await user.selectOptions(within(form).getByLabelText(/^hsn code/i), HSN_ID);
    await user.selectOptions(within(form).getByLabelText(/^tax rate/i), RATE_IDS.gst5);
    await user.clear(within(form).getByLabelText(/^starts on/i));
    await user.type(within(form).getByLabelText(/^starts on/i), '2099-02-01');
    await user.type(within(form).getByLabelText(/^ends on/i), '2099-01-01');
    await user.click(within(form).getByRole('button', { name: 'Create assignment' }));
    expect(
      await within(form).findByText('Must be on or after the start date.'),
    ).toBeInTheDocument();

    await user.clear(within(form).getByLabelText(/^ends on/i));
    await user.click(within(form).getByRole('button', { name: 'Create assignment' }));
    await confirmPassword(user);
    expect(await screen.findByText('Assignment created.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/tax/assignments').at(-1)?.body).toEqual({
      targetType: 'PRODUCT',
      targetId: PRODUCT_ID,
      hsnCodeId: HSN_ID,
      taxRateId: RATE_IDS.gst5,
      effectiveFrom: '2099-02-01',
    });
    expect(requests).toContain('/admin/products?limit=20&page=1&q=kundan');
  });

  it('puts an overlap on the start date', async () => {
    signedIn();
    taxApi();
    const { user } = renderAt('/tax/assignments');
    await user.click(await screen.findByRole('button', { name: 'New assignment' }));
    const form = await screen.findByRole('region', { name: 'New assignment' });
    await user.selectOptions(within(form).getByLabelText(/^applies to/i), 'CATEGORY');
    await within(form).findByRole('option', { name: 'Necklaces' });
    await user.selectOptions(within(form).getByLabelText(/^category/i), 'Necklaces');
    await user.selectOptions(within(form).getByLabelText(/^hsn code/i), HSN_ID);
    await user.selectOptions(within(form).getByLabelText(/^tax rate/i), RATE_IDS.gst3);
    await user.click(within(form).getByRole('button', { name: 'Create assignment' }));
    expect(
      await within(form).findByText('Another assignment for this target covers these dates.'),
    ).toBeInTheDocument();
    expect(within(form).getByLabelText(/^starts on/i)).toHaveAttribute('aria-invalid', 'true');
  });

  it('lets only the end date change once an assignment has started', async () => {
    signedIn();
    taxApi();
    const { user } = renderAt('/tax/assignments');
    await user.click(await screen.findByRole('button', { name: 'Edit assignment for Necklaces' }));
    const form = await screen.findByRole('region', { name: 'Edit assignment for Necklaces' });
    expect(within(form).getByText(/only its end date can change/i)).toBeInTheDocument();
    expect(within(form).getByLabelText(/^tax rate/i)).toBeDisabled();
    await user.type(within(form).getByLabelText(/^ends on/i), '2099-03-31');
    await user.click(within(form).getByRole('button', { name: 'Save assignment' }));
    expect(await screen.findByText('Assignment saved.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/tax/assignments/${ASSIGNMENT_IDS.current}`)[0]?.body).toEqual({
      effectiveTo: '2099-03-31',
    });
  });
});

describe('GST settings', () => {
  it('saves the changed settings after the password check', async () => {
    signedIn();
    const api = taxApi();
    requireReauthOnce();
    const { user } = renderAt('/tax/settings');
    expect(await screen.findByText('GST not set up')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^legal name/i), 'Asha Jewels Pvt Ltd');
    await user.type(screen.getByLabelText(/^gstin/i), '29aaaaa0000a1z5');
    await user.type(screen.getByLabelText(/^state code/i), '27');
    await user.click(screen.getByRole('button', { name: 'Save GST settings' }));
    expect(
      await screen.findByText('The first 2 digits must match the state code.'),
    ).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/^gstin/i));
    await user.type(screen.getByLabelText(/^gstin/i), '27aaaaa0000a1z5');
    await user.type(screen.getByLabelText(/^address line 1/i), '1 MG Road');
    await user.type(screen.getByLabelText(/^city/i), 'Pune');
    await user.type(screen.getByLabelText(/^pincode/i), '411001');
    await user.selectOptions(screen.getByLabelText(/^create the invoice/i), 'ON_CONFIRMED');
    await user.click(screen.getByRole('button', { name: 'Save GST settings' }));
    await confirmPassword(user);
    expect(await screen.findByText('GST settings saved.')).toBeInTheDocument();
    expect(callsTo('PATCH', '/admin/tax/settings').at(-1)?.body).toEqual({
      sellerLegalName: 'Asha Jewels Pvt Ltd',
      sellerGstin: '27AAAAA0000A1Z5',
      sellerStateCode: '27',
      sellerAddress: { line1: '1 MG Road', line2: null, city: 'Pune', pincode: '411001' },
      invoiceTrigger: 'ON_CONFIRMED',
    });
    expect(api.settings.sellerStateCode).toBe('27');
    await waitFor(() => expect(screen.queryByText('GST not set up')).not.toBeInTheDocument());
  });

  it('asks for the shipping rate and shows API field errors', async () => {
    signedIn();
    taxApi({ sellerStateCode: '27', sellerGstin: '27AAAAA0000A1Z5' });
    const { user } = renderAt('/tax/settings');
    await user.selectOptions(await screen.findByLabelText(/^tax on shipping/i), 'FIXED_RATE');
    await user.click(screen.getByRole('button', { name: 'Save GST settings' }));
    expect(await screen.findByText('Choose the rate for shipping.')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/^shipping tax rate/i), RATE_IDS.gst5);

    await user.clear(screen.getByLabelText(/^gstin/i));
    await user.type(screen.getByLabelText(/^gstin/i), BAD_CHECKSUM_GSTIN);
    await user.click(screen.getByRole('button', { name: 'Save GST settings' }));
    expect(await screen.findByText('Enter a valid 15-character GSTIN.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^gstin/i)).toHaveAttribute('aria-invalid', 'true');
    expect(callsTo('PATCH', '/admin/tax/settings')[0]?.body).toEqual({
      sellerGstin: BAD_CHECKSUM_GSTIN,
      shippingTaxTreatment: 'FIXED_RATE',
      shippingFixedTaxRateId: RATE_IDS.gst5,
    });
  });

  it('is read-only without tax.update', async () => {
    signedIn(catalogManager, ['tax.view']);
    taxApi();
    renderAt('/tax/settings');
    expect(
      await screen.findByText('You can see GST settings but not change them.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^gstin/i)).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save GST settings' })).not.toBeInTheDocument();
  });

  it('previews tax on sample lines', async () => {
    signedIn();
    taxApi({ sellerStateCode: '27', sellerGstin: '27AAAAA0000A1Z5' });
    const { user } = renderAt('/tax/settings');
    const card = await screen.findByRole('region', { name: 'Preview tax' });
    await user.type(within(card).getByLabelText(/line 1 hsn code/i), '7117');
    await user.type(within(card).getByLabelText(/line 1 rate/i), '3');
    await user.type(within(card).getByLabelText(/line 1 value/i), '1030');
    await user.type(within(card).getByLabelText(/ship to state code/i), '99');
    await user.click(within(card).getByRole('button', { name: 'Preview tax' }));
    expect(await within(card).findByText('Unknown state code.')).toBeInTheDocument();

    await user.clear(within(card).getByLabelText(/ship to state code/i));
    await user.type(within(card).getByLabelText(/ship to state code/i), '27');
    await user.click(within(card).getByRole('button', { name: 'Preview tax' }));
    const result = await within(card).findByRole('region', { name: 'Preview result' });
    expect(within(result).getByText(/within the state/i)).toBeInTheDocument();
    expect(within(result).getByText('CGST 1.5% ₹15 + SGST 1.5% ₹15')).toBeInTheDocument();
    expect(within(result).getAllByText('₹1,030').length).toBeGreaterThan(0);
    expect(callsTo('POST', '/admin/tax/preview').at(-1)?.body).toEqual({
      lines: [{ hsnCode: '7117', ratePercent: '3.00', netLineValue: '1030.00' }],
      destinationStateCode: '27',
    });
  });
});
