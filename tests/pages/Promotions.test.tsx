import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { marketingApi, MK, renderMarketing } from '../msw/marketingApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

const setDate = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('promotion list', () => {
  it('lists promotions with their status and keeps the filters in the address', async () => {
    signedIn();
    marketingApi();
    const { user, location } = renderMarketing('/promotions');
    const table = await screen.findByRole('table', { name: 'Promotions' });
    const diwali = within(table).getByRole('link', { name: 'Diwali earrings sale' });
    expect(diwali).toHaveAttribute('href', `/promotions/${MK.diwali}`);
    const row = diwali.closest('tr') as HTMLElement;
    expect(within(row).getByText('1 category')).toBeInTheDocument();
    expect(within(row).getByText('10% off')).toBeInTheDocument();
    expect(within(row).getByText('Active')).toBeInTheDocument();
    const monsoon = within(table).getByRole('link', { name: 'Monsoon brand week' }).closest('tr');
    expect(within(monsoon as HTMLElement).getByText('2 brands')).toBeInTheDocument();
    expect(within(monsoon as HTMLElement).getByText('₹150 off')).toBeInTheDocument();
    expect(within(monsoon as HTMLElement).getByText('Paused')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Status'), 'PAUSED');
    await waitFor(() => expect(location()).toBe('/promotions?status=PAUSED'));
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Diwali earrings sale' })).not.toBeInTheDocument(),
    );
    fireEvent.change(screen.getByLabelText('Running on or after'), {
      target: { value: '2026-12-01' },
    });
    await waitFor(() => expect(location()).toBe('/promotions?status=PAUSED&from=2026-12-01'));
    await waitFor(() =>
      expect(requests).toContain('/admin/promotions?from=2026-12-01&limit=25&page=1&status=PAUSED'),
    );
  });
});

describe('promotion form', () => {
  it('checks the targets and creates a published category promotion', async () => {
    signedIn();
    marketingApi();
    const { user, location } = renderMarketing('/promotions/new');
    await user.type(await screen.findByLabelText(/^name/i), 'Wedding season');
    await user.selectOptions(screen.getByLabelText(/^applies to/i), 'CATEGORY');
    await user.type(screen.getByLabelText(/^percentage off/i), '15');
    await user.type(screen.getByLabelText(/^maximum discount/i), '300');
    setDate(/^starts/i, '2030-01-10T10:00');
    setDate(/^ends/i, '2030-01-01T10:00');
    await user.click(screen.getByRole('button', { name: 'Create promotion' }));
    expect(await screen.findByText('Choose at least one category.')).toBeInTheDocument();
    expect(screen.getByText('End must be after the start date.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/promotions')).toHaveLength(0);

    setDate(/^ends/i, '2030-02-01T23:59');
    const group = screen.getByRole('group', { name: 'Categories in this promotion' });
    await user.selectOptions(await within(group).findByLabelText('Choose a category'), MK.earrings);
    await user.click(within(group).getByRole('button', { name: /^add to/i }));
    await waitFor(() =>
      expect(screen.queryByText('Choose at least one category.')).not.toBeInTheDocument(),
    );
    expect(screen.getByLabelText('Include sub-categories')).toBeChecked();
    await user.selectOptions(screen.getByLabelText(/^after saving/i), 'SCHEDULED');
    await user.click(screen.getByRole('button', { name: 'Create promotion' }));

    expect(await screen.findByText('Promotion created.')).toBeInTheDocument();
    expect(location()).toBe('/promotions/72000000-0000-4000-8000-000000000101');
    expect(callsTo('POST', '/admin/promotions')[0]?.body).toEqual({
      name: 'Wedding season',
      scope: 'CATEGORY',
      targetIds: [MK.earrings],
      includeDescendants: true,
      discountType: 'PERCENTAGE',
      discountValue: '15',
      maxDiscountAmount: '300',
      startsAt: '2030-01-10T10:00:00+05:30',
      endsAt: '2030-02-01T23:59:00+05:30',
      status: 'SCHEDULED',
    });
    expect(screen.getByText('Scheduled')).toBeInTheDocument();
  });

  it('sends the new targets with a changed scope and only the changed fields', async () => {
    signedIn();
    marketingApi();
    const { user } = renderMarketing(`/promotions/${MK.draft}`);
    const products = await screen.findByRole('group', { name: 'Products in this promotion' });
    expect(
      await within(products).findByRole('button', { name: 'Remove Pearl studs' }),
    ).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/^applies to/i), 'BRAND');
    const brands = screen.getByRole('group', { name: 'Brands in this promotion' });
    expect(within(brands).getByText('None chosen.')).toBeInTheDocument();
    await user.selectOptions(await within(brands).findByLabelText('Choose a brand'), MK.aurum);
    await user.click(within(brands).getByRole('button', { name: /^add to/i }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/promotions/${MK.draft}`)[0]?.body).toEqual({
      scope: 'BRAND',
      targetIds: [MK.aurum],
    });
  });

  it('keeps the dates of an ended promotion fixed but lets other fields change', async () => {
    signedIn();
    marketingApi();
    const { user } = renderMarketing(`/promotions/${MK.summer}`);
    expect(await screen.findByText(/this promotion has ended/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^starts/i)).toHaveAttribute('readonly');
    expect(screen.getByLabelText(/^ends/i)).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();
    const priority = screen.getByLabelText(/^priority/i);
    await user.clear(priority);
    await user.type(priority, '5');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/promotions/${MK.summer}`)[0]?.body).toEqual({ priority: 5 });
  });

  it('is read-only for a viewer, with no actions', async () => {
    signedIn(catalogManager, ['promotions.view']);
    marketingApi();
    renderMarketing(`/promotions/${MK.diwali}`);
    expect(
      await screen.findByText('You can see this promotion but not change it.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });
});

describe('promotion actions', () => {
  it('pauses an active promotion and resumes it', async () => {
    signedIn();
    marketingApi();
    const { user } = renderMarketing(`/promotions/${MK.diwali}`);
    await screen.findByRole('heading', { level: 1, name: 'Diwali earrings sale' });
    // Applied to orders and active: the API refuses a delete, so it is not offered.
    expect(screen.queryByRole('button', { name: 'Delete promotion' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    const dialog = await screen.findByRole('dialog', { name: 'Pause Diwali earrings sale?' });
    await user.click(within(dialog).getByRole('button', { name: 'Pause' }));
    expect(await screen.findByText('Promotion paused.')).toBeInTheDocument();
    expect(callsTo('POST', `/admin/promotions/${MK.diwali}/pause`)).toHaveLength(1);

    await user.click(await screen.findByRole('button', { name: 'Resume' }));
    const resume = await screen.findByRole('dialog', { name: 'Resume Diwali earrings sale?' });
    await user.click(within(resume).getByRole('button', { name: 'Resume' }));
    expect(await screen.findByText('Promotion resumed.')).toBeInTheDocument();
    expect(callsTo('POST', `/admin/promotions/${MK.diwali}/resume`)).toHaveLength(1);
    expect(await screen.findByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });

  it('loads the latest state when the promotion changed meanwhile (409)', async () => {
    signedIn();
    const data = marketingApi();
    const { user } = renderMarketing(`/promotions/${MK.diwali}`);
    await user.click(await screen.findByRole('button', { name: 'Pause' }));
    const dialog = await screen.findByRole('dialog', { name: 'Pause Diwali earrings sale?' });
    // Someone else pauses it first.
    const row = data.promotions.find((p) => p.id === MK.diwali);
    if (row !== undefined) row.storedStatus = 'PAUSED';
    await user.click(within(dialog).getByRole('button', { name: 'Pause' }));
    expect(
      await screen.findByText(
        'A paused promotion cannot be paused. The page now shows the latest version.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Resume' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();
  });

  it('publishes a draft and deletes another draft', async () => {
    signedIn();
    marketingApi();
    const { user, location } = renderMarketing(`/promotions/${MK.draft}`);
    await user.click(await screen.findByRole('button', { name: 'Publish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publish Spring preview?' });
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Promotion published.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/promotions/${MK.draft}`)[0]?.body).toEqual({
      status: 'SCHEDULED',
    });

    await user.click(await screen.findByRole('button', { name: 'Delete promotion' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete Spring preview?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete promotion' }));
    await waitFor(() => expect(location()).toBe('/promotions'));
    expect(callsTo('DELETE', `/admin/promotions/${MK.draft}`)).toHaveLength(1);
  });

  it('says why an expired promotion applied to orders cannot be deleted', async () => {
    signedIn();
    marketingApi();
    const { user } = renderMarketing(`/promotions/${MK.summer}`);
    await user.click(await screen.findByRole('button', { name: 'Delete promotion' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Summer sale 2026?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete promotion' }));
    expect(
      await within(dialog).findByText(
        'This promotion was applied to orders and cannot be deleted.',
      ),
    ).toBeInTheDocument();
  });
});
