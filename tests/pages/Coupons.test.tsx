import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { marketingApi, MK, renderMarketing, requireMarketingReauthOnce } from '../msw/marketingApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

type User = ReturnType<typeof renderMarketing>['user'];

async function confirmPassword(user: User) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

const setDate = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('coupon list', () => {
  it('lists coupons with usage and keeps the filters in the address', async () => {
    signedIn();
    marketingApi();
    const { user, location } = renderMarketing('/coupons');
    const table = await screen.findByRole('table', { name: 'Coupons' });
    const festive = within(table).getByRole('link', { name: 'FESTIVE500' });
    expect(festive).toHaveAttribute('href', `/coupons/${MK.festive}`);
    const row = festive.closest('tr') as HTMLElement;
    expect(within(row).getByText('₹500 off')).toBeInTheDocument();
    expect(within(row).getByText('₹4,999')).toBeInTheDocument();
    expect(within(row).getByText('37 / 1000')).toBeInTheDocument();
    expect(within(row).getByText('Running')).toBeInTheDocument();
    const welcome = within(table).getByRole('link', { name: 'WELCOME10' }).closest('tr');
    expect(within(welcome as HTMLElement).getByText('10% off, up to ₹200')).toBeInTheDocument();
    expect(within(welcome as HTMLElement).getByText('0 / no limit')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New coupon' })).toHaveAttribute(
      'href',
      '/coupons/new',
    );

    await user.selectOptions(screen.getByLabelText('Validity'), 'expired');
    await waitFor(() => expect(location()).toBe('/coupons?validity=expired'));
    expect(await screen.findByRole('link', { name: 'OLDSALE' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'FESTIVE500' })).not.toBeInTheDocument();
    expect(requests).toContain('/admin/coupons?limit=25&page=1&validity=expired');

    await user.type(screen.getByLabelText('Search'), 'zzz');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('No coupons match these filters')).toBeInTheDocument();
    expect(location()).toBe('/coupons?validity=expired&q=zzz');
  });

  it('shows no create or change controls to a viewer', async () => {
    signedIn(catalogManager, ['coupons.view']);
    marketingApi();
    renderMarketing('/coupons');
    expect(await screen.findByRole('table', { name: 'Coupons' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New coupon' })).not.toBeInTheDocument();
  });
});

describe('coupon form', () => {
  it('enforces the usage-limit rule and creates a coupon', async () => {
    signedIn();
    marketingApi();
    const { user, location } = renderMarketing('/coupons/new');
    await user.type(await screen.findByLabelText(/^code/i), 'diwali10');
    await user.type(screen.getByLabelText(/^percentage off/i), '10');
    await user.type(screen.getByLabelText(/^maximum discount/i), '200');
    setDate(/^starts/i, '2030-10-01T00:00');
    setDate(/^expires/i, '2030-11-01T23:59');
    await user.click(screen.getByLabelText('Limit the total number of uses'));
    await user.click(screen.getByRole('button', { name: 'Create coupon' }));
    expect(
      await screen.findByText('Usage limit is required when usage limit is enabled.'),
    ).toBeInTheDocument();

    const limit = screen.getByLabelText(/^usage limit/i);
    await user.type(limit, '0');
    await user.click(screen.getByRole('button', { name: 'Create coupon' }));
    expect(
      await screen.findByText('Must be at least 1 when usage limit is enabled.'),
    ).toBeInTheDocument();
    expect(limit).toHaveAttribute('aria-invalid', 'true');
    await user.clear(limit);
    await user.type(limit, '-5');
    await user.click(screen.getByRole('button', { name: 'Create coupon' }));
    expect(await screen.findByText('Must be a whole number of at least 1.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/coupons')).toHaveLength(0);

    await user.clear(limit);
    await user.type(limit, '500');
    const categories = screen.getByRole('group', { name: 'Only these categories' });
    await user.selectOptions(
      await within(categories).findByLabelText('Choose a category'),
      MK.jhumkas,
    );
    await user.click(within(categories).getByRole('button', { name: /add to only these/i }));
    expect(within(categories).getByRole('button', { name: 'Remove Jhumkas' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Create coupon' }));
    expect(await screen.findByText('Coupon created.')).toBeInTheDocument();
    expect(location()).toMatch(/^\/coupons\/71000000-0000-4000-8000-000000000101$/);
    expect(callsTo('POST', '/admin/coupons')).toHaveLength(1);
    expect(callsTo('POST', '/admin/coupons')[0]?.body).toEqual({
      code: 'DIWALI10',
      description: null,
      discountType: 'PERCENTAGE',
      discountValue: '10',
      maxDiscountAmount: '200',
      minOrderValue: null,
      startsAt: '2030-10-01T00:00:00+05:30',
      expiresAt: '2030-11-01T23:59:00+05:30',
      usageLimitEnabled: true,
      usageLimit: 500,
      perCustomerLimit: null,
      firstOrderOnly: false,
      isCombinableWithPromotions: false,
      isPublic: false,
      applicability: {
        includeProductIds: [],
        includeCategoryIds: [MK.jhumkas],
        includeBrandIds: [],
        includeCollectionIds: [],
        excludeProductIds: [],
        excludeCategoryIds: [],
        excludeBrandIds: [],
        excludeCollectionIds: [],
      },
      status: 'ACTIVE',
    });
    expect(screen.getByRole('heading', { level: 1, name: 'DIWALI10' })).toBeInTheDocument();
  });

  it('puts a duplicate code on the code field', async () => {
    signedIn();
    marketingApi();
    const { user } = renderMarketing('/coupons/new');
    await user.selectOptions(await screen.findByLabelText(/^discount type/i), 'FIXED_AMOUNT');
    expect(screen.queryByLabelText(/^maximum discount/i)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^code/i), 'festive500');
    await user.type(screen.getByLabelText(/^amount off/i), '250');
    setDate(/^expires/i, '2030-11-01T23:59');
    await user.click(screen.getByRole('button', { name: 'Create coupon' }));
    expect(await screen.findByText('Coupon code FESTIVE500 already exists.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^code/i)).toHaveAttribute('aria-invalid', 'true');
  });

  it('edits a used coupon: code locked, limit not below uses, only changes are sent', async () => {
    signedIn();
    marketingApi();
    const { user } = renderMarketing(`/coupons/${MK.festive}`);
    const code = await screen.findByLabelText(/^code/i);
    expect(code).toHaveAttribute('readonly');
    expect(
      screen.getByText('The code cannot change after the coupon has been used.'),
    ).toBeInTheDocument();
    // Names of chosen targets come from the lookups.
    const excluded = screen.getByRole('group', { name: 'Never these products' });
    expect(
      await within(excluded).findByRole('button', { name: 'Remove Kundan jhumkas' }),
    ).toBeInTheDocument();

    const limit = screen.getByLabelText(/^usage limit/i);
    await user.clear(limit);
    await user.type(limit, '20');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByText('Cannot be lower than redemptions already used (37).'),
    ).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/coupons/${MK.festive}`)).toHaveLength(0);

    await user.clear(limit);
    await user.type(limit, '2000');
    const minOrder = screen.getByLabelText(/^minimum order value/i);
    await user.clear(minOrder);
    await user.type(minOrder, '2999');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/coupons/${MK.festive}`)[0]?.body).toEqual({
      minOrderValue: '2999',
      usageLimit: 2000,
    });

    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Nothing to save: no field has changed.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/coupons/${MK.festive}`)).toHaveLength(1);
  });

  it('asks for the password again when the API wants it, then saves', async () => {
    signedIn();
    marketingApi();
    const { user } = renderMarketing(`/coupons/${MK.welcome}`);
    const description = await screen.findByLabelText(/^description/i);
    await user.type(description, 'Welcome offer');
    requireMarketingReauthOnce();
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await confirmPassword(user);
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument();
    const patches = callsTo('PATCH', `/admin/coupons/${MK.welcome}`);
    expect(patches).toHaveLength(2);
    expect(patches[1]?.body).toEqual({ description: 'Welcome offer' });
  });

  it('is read-only for a viewer', async () => {
    signedIn(catalogManager, ['coupons.view']);
    marketingApi();
    renderMarketing(`/coupons/${MK.welcome}`);
    expect(
      await screen.findByText('You can see this coupon but not change it.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^code/i)).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Activate' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete coupon' })).not.toBeInTheDocument();
  });
});

describe('coupon actions', () => {
  it('deactivates after confirming and offers no delete once used', async () => {
    signedIn();
    marketingApi();
    const { user } = renderMarketing(`/coupons/${MK.festive}`);
    await screen.findByRole('heading', { level: 1, name: 'FESTIVE500' });
    expect(screen.queryByRole('button', { name: 'Delete coupon' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    const dialog = await screen.findByRole('dialog', { name: 'Deactivate FESTIVE500?' });
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByText('Coupon deactivated.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/coupons/${MK.festive}`)[0]?.body).toEqual({
      status: 'INACTIVE',
    });
    expect(await screen.findByRole('button', { name: 'Activate' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Activate' }));
    expect(await screen.findByText('Coupon activated.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/coupons/${MK.festive}`)[1]?.body).toEqual({
      status: 'ACTIVE',
    });
  });

  it('deletes an unused coupon', async () => {
    signedIn();
    marketingApi();
    const { user, location } = renderMarketing(`/coupons/${MK.welcome}`);
    await user.click(await screen.findByRole('button', { name: 'Delete coupon' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete WELCOME10?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete coupon' }));
    await waitFor(() => expect(location()).toBe('/coupons'));
    expect(callsTo('DELETE', `/admin/coupons/${MK.welcome}`)).toHaveLength(1);
  });

  it('says why a coupon the API counts as used cannot be deleted', async () => {
    signedIn();
    marketingApi();
    const { user } = renderMarketing(`/coupons/${MK.ghost}`);
    await user.click(await screen.findByRole('button', { name: 'Delete coupon' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete GHOST?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete coupon' }));
    expect(
      await within(dialog).findByText('This coupon has been used and can only be deactivated.'),
    ).toBeInTheDocument();
  });
});

describe('coupon usage', () => {
  it('shows who used the coupon on which order', async () => {
    signedIn();
    marketingApi();
    const { user, location } = renderMarketing(`/coupons/${MK.festive}`);
    await user.click(await screen.findByRole('link', { name: 'Usage (37)' }));
    const table = await screen.findByRole('table', { name: 'Coupon usage' });
    expect(within(table).getByRole('link', { name: 'ORD-2026-000101' })).toHaveAttribute(
      'href',
      `/orders/${MK.order1}`,
    );
    expect(within(table).getByRole('link', { name: 'Meera Iyer' })).toHaveAttribute(
      'href',
      `/customers/${MK.customer1}`,
    );
    expect(within(table).getByText('meera@example.com')).toBeInTheDocument();
    expect(within(table).getByText('No name')).toBeInTheDocument();
    expect(screen.getByText('₹18,500')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Usage (37)' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await user.selectOptions(screen.getByLabelText('Usage status'), 'RELEASED');
    await waitFor(() =>
      expect(location()).toBe(`/coupons/${MK.festive}?tab=usage&usageStatus=RELEASED`),
    );
    await waitFor(() =>
      expect(within(table).queryByText('ORD-2026-000101')).not.toBeInTheDocument(),
    );
    expect(requests).toContain(
      `/admin/coupons/${MK.festive}/usage?limit=25&page=1&status=RELEASED`,
    );
  });

  it('hides e-mail addresses and links from a viewer without those permissions', async () => {
    signedIn(catalogManager, ['coupons.view']);
    marketingApi({ canSeePii: false });
    renderMarketing(`/coupons/${MK.festive}?tab=usage`);
    const table = await screen.findByRole('table', { name: 'Coupon usage' });
    expect(within(table).getByText('m***@example.com')).toBeInTheDocument();
    expect(within(table).queryByRole('link')).not.toBeInTheDocument();
    expect(
      screen.getByText('E-mail addresses are partly hidden because you cannot view customers.'),
    ).toBeInTheDocument();
  });
});
