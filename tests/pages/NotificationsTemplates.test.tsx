import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  notificationsApi,
  renderNotificationPages,
  requireReauthOnce,
  TEMPLATE_IDS,
} from '../msw/notificationsApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

type User = ReturnType<typeof renderNotificationPages>['user'];

const shippedPath = `/notifications/templates/${TEMPLATE_IDS.shippedEmail}`;
const patchPath = (id: string) => `/admin/notifications/templates/${id}`;
const form = () => screen.findByRole('form', { name: 'Edit template' });

async function confirmPassword(user: User) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

describe('notification templates', () => {
  it('lists templates 25 a page and filters by event and channel in the address', async () => {
    signedIn();
    notificationsApi();
    const { user, location } = renderNotificationPages('/notifications/templates');
    const table = await screen.findByRole('table', { name: 'Notification templates' });
    expect(within(table).getAllByRole('row')).toHaveLength(26);
    expect(screen.getByText('27 templates')).toBeInTheDocument();
    expect(requests).toContain('/admin/notifications/templates?limit=25&page=1');
    expect(within(table).getByRole('link', { name: 'Order shipped' })).toHaveAttribute(
      'href',
      shippedPath,
    );
    expect(screen.getByRole('link', { name: 'Next' })).toHaveAttribute(
      'href',
      '/notifications/templates?page=2',
    );
    // Tabs of Settings: the settings tab shows with settings.view (a Superadmin has it).
    expect(screen.getByRole('link', { name: 'Delivery log' })).toHaveAttribute(
      'href',
      '/notifications/logs',
    );

    await user.selectOptions(screen.getByLabelText('Channel'), 'WHATSAPP');
    await waitFor(() => expect(location()).toBe('/notifications/templates?channel=WHATSAPP'));
    expect(await screen.findByText('5 templates')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Event'), 'ORDER_SHIPPED');
    await waitFor(() =>
      expect(location()).toBe('/notifications/templates?channel=WHATSAPP&event=ORDER_SHIPPED'),
    );
    expect(await screen.findByText('1 template')).toBeInTheDocument();
    expect(requests).toContain(
      '/admin/notifications/templates?channel=WHATSAPP&event=ORDER_SHIPPED&limit=25&page=1',
    );
    await user.click(screen.getByRole('link', { name: 'Clear filters' }));
    await waitFor(() => expect(location()).toBe('/notifications/templates'));
    expect(await screen.findByText('27 templates')).toBeInTheDocument();
  });

  it('shows an email template with a sandboxed preview that loads nothing', async () => {
    signedIn();
    notificationsApi();
    renderNotificationPages(shippedPath, { listSearch: 'channel=EMAIL' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Order shipped' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Templates' })).toHaveAttribute(
      'href',
      '/notifications/templates?channel=EMAIL',
    );
    expect(requests).toContain('/admin/notifications/templates?limit=100&page=1');

    const details = screen.getByRole('region', { name: 'Details' });
    expect(details).toHaveTextContent('Order shipped');
    expect(within(details).getByText('3')).toBeInTheDocument();
    const variables = screen.getByRole('list', { name: 'Allowed variables' });
    expect(within(variables).getByText('{{trackingUrl}}')).toBeInTheDocument();

    const content = screen.getByRole('region', { name: 'Content' });
    expect(content).toHaveTextContent('Subject: Your order [orderNumber] is on its way');
    const frame = within(content).getByTitle('Email preview');
    expect(frame).toHaveAttribute('sandbox', '');
    const doc = frame.getAttribute('srcdoc') ?? '';
    expect(doc).toContain("default-src 'none'");
    expect(doc).toContain('<span class="ph">[firstName]</span>');
    // The template's markup stays inside the frame: never in the admin page itself.
    expect(document.querySelector('img[onerror]')).toBeNull();
    expect(within(content).getByLabelText('HTML source')).toHaveTextContent('onerror="alert(1)"');
  });

  it('saves only the changed email fields and shows the new version', async () => {
    signedIn();
    notificationsApi();
    const { user } = renderNotificationPages(shippedPath);
    const edit = await form();
    expect(within(edit).queryByLabelText(/approved template name/i)).not.toBeInTheDocument();

    await user.click(within(edit).getByRole('button', { name: 'Save changes' }));
    expect(await within(edit).findByText('Nothing has changed.')).toBeVisible();

    const subject = within(edit).getByLabelText(/^subject/i);
    await user.clear(subject);
    await user.type(subject, 'Shipped: {{{{orderNumber}} for {{{{nickname}}');
    await user.click(within(edit).getByRole('button', { name: 'Save changes' }));
    expect(
      await within(edit).findByText('Unknown variables: nickname. Use only the variables listed.'),
    ).toBeVisible();
    expect(callsTo('PATCH', patchPath(TEMPLATE_IDS.shippedEmail))).toHaveLength(0);

    await user.clear(subject);
    await user.type(subject, '  Shipped: {{{{orderNumber}}  ');
    await user.click(within(edit).getByRole('button', { name: 'Show preview' }));
    expect(within(edit).getByText('Shipped: [orderNumber]')).toBeVisible();
    await user.click(within(edit).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Template saved. Version 4.')).toBeInTheDocument();
    expect(callsTo('PATCH', patchPath(TEMPLATE_IDS.shippedEmail))[0]?.body).toEqual({
      subject: 'Shipped: {{orderNumber}}',
    });
    expect(screen.getByRole('region', { name: 'Content' })).toHaveTextContent(
      'Subject: Shipped: [orderNumber]',
    );
  });

  it('edits only the provider mapping of a WhatsApp template', async () => {
    signedIn();
    notificationsApi();
    const { user } = renderNotificationPages(
      `/notifications/templates/${TEMPLATE_IDS.shippedWhatsapp}`,
    );
    const edit = await form();
    expect(within(edit).queryByLabelText(/^subject/i)).not.toBeInTheDocument();
    expect(within(edit).queryByLabelText(/message/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Message text')).toHaveTextContent(
      'Hi {{1}}, your order {{2}} has shipped. Track it: {{3}}',
    );
    expect(screen.getByRole('region', { name: 'Details' })).toHaveTextContent(
      '{{1}} = firstName, {{2}} = orderNumber, {{3}} = trackingUrl',
    );

    const name = within(edit).getByLabelText(/approved template name/i);
    await user.clear(name);
    await user.type(name, 'Order Shipped');
    const order = within(edit).getByLabelText(/parameter order/i);
    await user.clear(order);
    await user.type(order, 'firstName, awb, password');
    await user.click(within(edit).getByRole('button', { name: 'Save changes' }));
    expect(
      await within(edit).findByText('Use lowercase letters, digits and underscores only.'),
    ).toBeVisible();
    expect(
      within(edit).getByText('Unknown variables: password. Use only the variables listed.'),
    ).toBeVisible();

    await user.clear(name);
    await user.type(name, 'order_shipped_v2');
    await user.clear(order);
    await user.type(order, 'firstName, orderNumber, awb');
    await user.selectOptions(within(edit).getByLabelText(/approval status/i), 'SUBMITTED');
    await user.click(within(edit).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Template saved. Version 3.')).toBeInTheDocument();
    expect(callsTo('PATCH', patchPath(TEMPLATE_IDS.shippedWhatsapp))[0]?.body).toEqual({
      providerTemplateName: 'order_shipped_v2',
      approvalStatus: 'SUBMITTED',
      variableOrder: ['firstName', 'orderNumber', 'awb'],
    });
  });

  it('shows variants read-only', async () => {
    signedIn();
    notificationsApi();
    renderNotificationPages(`/notifications/templates/${TEMPLATE_IDS.outForDeliveryWhatsapp}`);
    const variants = await screen.findByRole('region', { name: 'Variants' });
    expect(variants).toHaveTextContent('COD');
    expect(variants).toHaveTextContent('Approved template: order_out_for_delivery_cod_v1');
    expect(within(variants).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('does not overwrite a template someone else changed meanwhile', async () => {
    signedIn();
    const { templates } = notificationsApi();
    const { user } = renderNotificationPages(shippedPath);
    const edit = await form();
    const stored = templates.find((t) => t.id === TEMPLATE_IDS.shippedEmail)!;
    stored.name = 'Order shipped (new)';
    stored.updatedAt = '2026-12-24T11:00:00.000Z';

    await user.clear(within(edit).getByLabelText(/^name/i));
    await user.type(within(edit).getByLabelText(/^name/i), 'Shipping update');
    await user.click(within(edit).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(/Someone else changed this template meanwhile/)).toBeVisible();
    expect(callsTo('PATCH', patchPath(TEMPLATE_IDS.shippedEmail))).toHaveLength(0);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Order shipped (new)' }),
    ).toBeVisible();
    expect(within(await form()).getByLabelText(/^name/i)).toHaveValue('Order shipped (new)');
  });

  it('asks for the password again when the API wants it, then saves', async () => {
    signedIn();
    notificationsApi();
    requireReauthOnce();
    const { user } = renderNotificationPages(shippedPath);
    const edit = await form();
    await user.selectOptions(within(edit).getByLabelText(/^status/i), 'INACTIVE');
    await user.click(within(edit).getByRole('button', { name: 'Save changes' }));
    await confirmPassword(user);
    expect(await screen.findByText('Template saved. Version 3.')).toBeInTheDocument();
    expect(callsTo('PATCH', patchPath(TEMPLATE_IDS.shippedEmail))).toHaveLength(2);
    expect(callsTo('PATCH', patchPath(TEMPLATE_IDS.shippedEmail))[1]?.body).toEqual({
      status: 'INACTIVE',
    });
    expect(callsTo('POST', '/admin/auth/reauth')).toHaveLength(1);
    await waitFor(() =>
      expect(within(screen.getByRole('banner')).getByText('Inactive')).toBeInTheDocument(),
    );
  });

  it('is read-only without notifications.update', async () => {
    signedIn(catalogManager, ['notifications.view']);
    notificationsApi();
    renderNotificationPages(shippedPath);
    expect(await screen.findByRole('heading', { level: 1, name: 'Order shipped' })).toBeVisible();
    expect(screen.queryByRole('form', { name: 'Edit template' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Activity' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });

  it('shows "not found" for an unknown or malformed template id', async () => {
    signedIn();
    notificationsApi();
    const first = renderNotificationPages(`/notifications/templates/${TEMPLATE_IDS.unknown}`);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/not found/i);
    first.unmount();

    requests.length = 0;
    renderNotificationPages('/notifications/templates/not-a-uuid');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/not found/i);
    expect(requests.some((r) => r.startsWith('/admin/notifications'))).toBe(false);
  });

  it('refuses the pages without notifications.view', async () => {
    signedIn(catalogManager, ['settings.view']);
    notificationsApi();
    renderNotificationPages('/notifications/templates');
    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this page' }),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/notifications'))).toBe(false);
  });
});
