import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn, superadmin } from '../msw/session';
import { PRIYA_ID, requireReauthOnce, ROLE_IDS, staffAdminApi } from '../msw/staffAdmin';
import { renderApp } from '../renderApp';

type User = ReturnType<typeof renderApp>['user'];

async function confirmPassword(user: User) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

afterEach(() => vi.restoreAllMocks());

describe('menu and access', () => {
  it('shows Administration to a Superadmin', async () => {
    signedIn();
    staffAdminApi();
    renderApp('/');
    await screen.findByRole('heading', { level: 1, name: /welcome/i });
    const nav = screen.getByRole('navigation', { name: 'Admin' });
    expect(within(nav).getByRole('link', { name: 'Staff & roles' })).toHaveAttribute(
      'href',
      '/admin-users',
    );
    expect(within(nav).getByRole('link', { name: 'Audit logs' })).toHaveAttribute(
      'href',
      '/audit-logs',
    );
  });

  it('leads staff who may only see roles to the Roles tab', async () => {
    signedIn(catalogManager, ['roles.view']);
    staffAdminApi();
    const { user, location } = renderApp('/profile');
    await screen.findByRole('heading', { level: 1, name: 'Your profile' });
    const nav = screen.getByRole('navigation', { name: 'Admin' });
    expect(within(nav).queryByRole('link', { name: 'Audit logs' })).not.toBeInTheDocument();
    await user.click(within(nav).getByRole('link', { name: 'Staff & roles' }));
    await screen.findByRole('table', { name: 'Roles' });
    expect(location()).toBe('/roles');
    expect(screen.queryByRole('link', { name: 'Staff' })).not.toBeInTheDocument();
  });

  it('refuses the staff page without its permission', async () => {
    signedIn(catalogManager, ['dashboard.view']);
    staffAdminApi();
    renderApp('/admin-users');
    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this page' }),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/users'))).toBe(false);
  });
});

describe('staff list', () => {
  it('lists staff and keeps filters in the address', async () => {
    signedIn();
    staffAdminApi();
    const { user, location } = renderApp('/admin-users');
    const table = await screen.findByRole('table', { name: 'Staff' });
    expect(within(table).getByRole('link', { name: 'Priya Shah' })).toHaveAttribute(
      'href',
      `/admin-users/${PRIYA_ID}`,
    );
    expect(within(table).getByText('Catalog manager')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Status'), 'SUSPENDED');
    expect(await screen.findByText('No staff match these filters')).toBeInTheDocument();
    expect(location()).toBe('/admin-users?status=SUSPENDED');

    await user.selectOptions(screen.getByLabelText('Status'), '');
    await user.type(screen.getByLabelText('Search'), 'priya');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(location()).toBe('/admin-users?q=priya'));
    expect(requests).toContain('/admin/users?limit=25&page=1&q=priya');
  });
});

describe('inviting staff', () => {
  it('asks for the password again, then sends the invitation', async () => {
    signedIn();
    staffAdminApi();
    requireReauthOnce();
    const { user, location } = renderApp('/admin-users/new');
    await user.type(await screen.findByLabelText(/email address/i), 'ravi@example.com');
    await user.type(screen.getByLabelText(/first name/i), 'Ravi');
    await user.click(await screen.findByLabelText('Support'));
    expect(screen.getByLabelText(/make this person a superadmin/i)).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Send invitation' }));
    await confirmPassword(user);
    expect(await screen.findByText(/invitation sent to ravi@example.com/i)).toBeInTheDocument();
    expect(location()).toBe('/admin-users/33333333-0000-4000-8000-000000000001');
    const posts = callsTo('POST', '/admin/users');
    expect(posts).toHaveLength(2);
    expect(posts[1]?.body).toEqual({
      email: 'ravi@example.com',
      firstName: 'Ravi',
      roleIds: [ROLE_IDS.support],
    });
  });

  it('checks the form before asking the API', async () => {
    signedIn();
    staffAdminApi();
    const { user } = renderApp('/admin-users/new');
    await user.click(await screen.findByRole('button', { name: 'Send invitation' }));
    expect(await screen.findByText('Enter an email address.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/users')).toHaveLength(0);
  });
});

describe('a staff member', () => {
  it('changes roles and says the person was signed out', async () => {
    signedIn();
    staffAdminApi();
    const { user } = renderApp(`/admin-users/${PRIYA_ID}`);
    await screen.findByRole('heading', { level: 1, name: 'Priya Shah' });
    const roles = screen.getByRole('region', { name: 'Roles' });
    await user.click(await within(roles).findByLabelText('Support'));
    await user.click(within(roles).getByRole('button', { name: 'Save roles' }));
    expect(
      await within(roles).findByText(/roles saved. they were signed out on 2 devices/i),
    ).toBeInTheDocument();
    expect(callsTo('PUT', `/admin/users/${PRIYA_ID}/roles`)[0]?.body).toEqual({
      roleIds: [ROLE_IDS.catalog, ROLE_IDS.support],
    });
  });

  it('suspends only with a reason', async () => {
    signedIn();
    staffAdminApi();
    const { user } = renderApp(`/admin-users/${PRIYA_ID}`);
    await screen.findByRole('heading', { level: 1, name: 'Priya Shah' });
    await user.click(screen.getByRole('button', { name: 'Suspend' }));
    const dialog = await screen.findByRole('dialog', { name: 'Suspend Priya Shah?' });
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    expect(await within(dialog).findByText(/give a reason/i)).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/users/${PRIYA_ID}/status`)).toHaveLength(0);

    await user.type(within(dialog).getByLabelText('Reason'), 'Left the team');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    expect(
      await screen.findByText(/status changed. they were signed out on one device/i),
    ).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/users/${PRIYA_ID}/status`)[0]?.body).toEqual({
      status: 'SUSPENDED',
      reason: 'Left the team',
    });
    expect(await screen.findByRole('button', { name: 'Reactivate' })).toBeInTheDocument();
  });

  it('blocks and unblocks a single permission', async () => {
    signedIn();
    staffAdminApi();
    const { user } = renderApp(`/admin-users/${PRIYA_ID}`);
    const card = await screen.findByRole('region', { name: 'Permissions' });
    await waitFor(() =>
      expect(within(card).getByRole('option', { name: 'Products · Create' })).toBeInTheDocument(),
    );
    await user.selectOptions(within(card).getByLabelText('Block a permission'), 'products.create');
    await user.type(within(card).getByLabelText('Reason (optional)'), 'Trainee');
    await user.click(within(card).getByRole('button', { name: 'Block' }));
    expect(
      await within(card).findByText('Permission blocked. They were signed out on one device.'),
    ).toBeInTheDocument();
    expect(callsTo('PUT', `/admin/users/${PRIYA_ID}/permission-overrides`)[0]?.body).toEqual({
      overrides: [{ permissionKey: 'products.create', reason: 'Trainee', effect: 'DENY' }],
    });
    await user.click(
      await within(card).findByRole('button', { name: 'Unblock Products · Create' }),
    );
    await waitFor(() =>
      expect(callsTo('PUT', `/admin/users/${PRIYA_ID}/permission-overrides`)[1]?.body).toEqual({
        overrides: [],
      }),
    );
  });

  it('offers no access changes on one’s own account', async () => {
    signedIn(superadmin);
    staffAdminApi();
    renderApp(`/admin-users/${superadmin.id}`);
    expect(await screen.findByText(/this is your own account/i)).toBeInTheDocument();
    expect(screen.getByText('You cannot change your own access.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
  });
});

describe('roles', () => {
  it('saves the permission matrix with a note for the audit log', async () => {
    signedIn();
    staffAdminApi();
    const { user } = renderApp(`/roles/${ROLE_IDS.support}`);
    await screen.findByRole('heading', { level: 1, name: 'Support' });
    const matrix = screen.getByRole('region', { name: 'Permission matrix' });
    expect(within(matrix).getByRole('checkbox', { name: 'Products: View' })).toBeChecked();
    await user.click(within(matrix).getByRole('checkbox', { name: 'Products: Export (critical)' }));
    await user.type(screen.getByLabelText(/note for the audit log/i), 'Monthly stock report');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByText(/permissions saved \(1 added, 0 removed\)/i),
    ).toBeInTheDocument();
    expect(callsTo('PUT', `/admin/roles/${ROLE_IDS.support}/permissions`)[0]?.body).toEqual({
      permissionKeys: ['products.view', 'products.export'],
      comment: 'Monthly stock report',
    });
    expect(callsTo('PATCH', `/admin/roles/${ROLE_IDS.support}`)).toHaveLength(0);
  });

  it('keeps a system role read-only for a non-Superadmin', async () => {
    signedIn(catalogManager, ['roles.view', 'roles.update', 'products.view']);
    staffAdminApi();
    renderApp(`/roles/${ROLE_IDS.admin}`);
    expect(
      await screen.findByText('Only a Superadmin can change a system role.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Products: View' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });

  it('creates a role after checking its code', async () => {
    signedIn();
    staffAdminApi();
    const { user, location } = renderApp('/roles/new');
    await user.type(await screen.findByLabelText(/^code/i), 'store-team');
    await user.type(screen.getByLabelText(/^name/i), 'Store team');
    await user.click(screen.getByRole('checkbox', { name: 'Products: View' }));
    await user.click(screen.getByRole('button', { name: 'Create role' }));
    expect(await screen.findByText(/use 2–30 capital letters/i)).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/^code/i));
    await user.type(screen.getByLabelText(/^code/i), 'store_team');
    await user.click(screen.getByRole('button', { name: 'Create role' }));
    await screen.findByRole('heading', { level: 1, name: 'Store team' });
    expect(location()).toBe('/roles/44444444-0000-4000-8000-000000000001');
    expect(callsTo('POST', '/admin/roles')[0]?.body).toEqual({
      code: 'STORE_TEAM',
      name: 'Store team',
      permissionKeys: ['products.view'],
    });
  });
});

describe('audit logs', () => {
  it('filters through the address and opens an entry in place', async () => {
    signedIn();
    staffAdminApi();
    const { user, location } = renderApp('/audit-logs');
    const table = await screen.findByRole('table', { name: 'Audit log entries' });
    expect(within(table).getByText('Asha Rao (Superadmin)')).toBeInTheDocument();
    expect(within(table).getByText('System')).toBeInTheDocument();

    await user.click(within(table).getAllByRole('button', { name: 'Details' })[0]!);
    expect(await screen.findByText('Left the team')).toBeInTheDocument();
    expect(screen.getByText('req-123')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Action'), 'LOGIN_FAILED');
    await user.click(screen.getByRole('button', { name: 'Apply filters' }));
    await waitFor(() => expect(location()).toBe('/audit-logs?action=LOGIN_FAILED'));
    await waitFor(() =>
      expect(screen.queryByText('Asha Rao (Superadmin)')).not.toBeInTheDocument(),
    );
    expect(requests).toContain('/admin/audit-logs?action=LOGIN_FAILED&limit=25&page=1');
  });

  it('exports the filtered entries after the password check', async () => {
    signedIn();
    staffAdminApi();
    requireReauthOnce();
    const created = vi.fn(() => 'blob:audit');
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: created, revokeObjectURL: vi.fn() }),
    );
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const { user } = renderApp('/audit-logs?outcome=FAILURE');
    await user.click(await screen.findByRole('button', { name: 'Export CSV' }));
    await confirmPassword(user);
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(created).toHaveBeenCalledTimes(1);
    expect(callsTo('POST', '/admin/audit-logs/export').at(-1)?.body).toEqual({
      outcome: 'FAILURE',
      format: 'csv',
    });
  });

  it('hides export without its permission', async () => {
    signedIn(catalogManager, ['audit_logs.view']);
    staffAdminApi();
    renderApp('/audit-logs');
    await screen.findByRole('table', { name: 'Audit log entries' });
    expect(screen.queryByRole('button', { name: 'Export CSV' })).not.toBeInTheDocument();
  });
});
