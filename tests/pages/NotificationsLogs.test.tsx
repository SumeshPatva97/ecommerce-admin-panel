import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  CUSTOMER_ID,
  LOG_IDS,
  notificationsApi,
  ORDER_ID,
  renderNotificationPages,
} from '../msw/notificationsApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

type User = ReturnType<typeof renderNotificationPages>['user'];

const logPath = (id: string) => `/notifications/logs?log=${id}`;
const resendPath = (id: string) => `/admin/notifications/${id}/resend`;
const detail = () => screen.findByRole('region', { name: 'Notification details' });

async function openResend(user: User) {
  await user.click(within(await detail()).getByRole('button', { name: 'Resend' }));
  return screen.findByRole('dialog', { name: 'Resend this notification?' });
}

describe('notification log', () => {
  it('lists notifications 25 a page with masked recipients and links', async () => {
    signedIn();
    notificationsApi();
    renderNotificationPages('/notifications/logs');
    const table = await screen.findByRole('table', { name: 'Notifications' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(26);
    expect(screen.getByText('27 notifications')).toBeInTheDocument();
    expect(requests).toContain('/admin/notifications/logs?limit=25&page=1');

    const first = rows[1]!;
    expect(first).toHaveTextContent('Order shipped');
    expect(within(first).getByText('m***a@example.com')).toBeInTheDocument();
    expect(within(first).getByText('Failed')).toBeInTheDocument();
    expect(within(first).getByText('PROVIDER_TIMEOUT')).toBeInTheDocument();
    expect(within(first).getByRole('link', { name: 'View order' })).toHaveAttribute(
      'href',
      `/orders/${ORDER_ID}`,
    );
    expect(within(first).getByRole('link', { name: 'View customer' })).toHaveAttribute(
      'href',
      `/customers/${CUSTOMER_ID}`,
    );
    // A staff alert's recipient is not a customer.
    const staffRow = rows.find((r) => r.textContent?.includes('Low stock alert'))!;
    expect(within(staffRow).queryByRole('link', { name: 'View customer' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Next' })).toHaveAttribute(
      'href',
      '/notifications/logs?page=2',
    );
  });

  it('filters by status, recipient and order number, checks them first and clears them', async () => {
    signedIn();
    notificationsApi();
    const { user, location } = renderNotificationPages('/notifications/logs');
    await screen.findByRole('table', { name: 'Notifications' });

    await user.selectOptions(screen.getByLabelText('Status'), 'FAILED');
    await waitFor(() => expect(location()).toBe('/notifications/logs?status=FAILED'));
    expect(await screen.findByText('2 notifications')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Recipient'), 'me');
    await user.type(screen.getByLabelText('Order number'), 'ORD-1');
    await user.type(screen.getByLabelText('From'), '2026-12-24');
    await user.type(screen.getByLabelText('To'), '2026-12-20');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('Enter at least 3 characters.')).toBeVisible();
    expect(screen.getByLabelText('Order number')).toHaveAccessibleDescription(
      'Use the full order number, e.g. ORD-261224-00001.',
    );
    expect(screen.getByLabelText('To')).toHaveAttribute('aria-invalid', 'true');
    expect(location()).toBe('/notifications/logs?status=FAILED');

    await user.type(screen.getByLabelText('Recipient'), 'era');
    await user.clear(screen.getByLabelText('Order number'));
    await user.type(screen.getByLabelText('Order number'), 'ord-261224-00001');
    await user.clear(screen.getByLabelText('From'));
    await user.clear(screen.getByLabelText('To'));
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() =>
      expect(location()).toBe(
        '/notifications/logs?status=FAILED&recipient=meera&orderNumber=ORD-261224-00001',
      ),
    );
    expect(await screen.findByText('1 notification')).toBeInTheDocument();
    expect(requests).toContain(
      '/admin/notifications/logs?limit=25&orderNumber=ORD-261224-00001&page=1&recipient=meera&status=FAILED',
    );

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(location()).toBe('/notifications/logs'));
    expect(await screen.findByText('27 notifications')).toBeInTheDocument();
    expect(screen.getByLabelText('Recipient')).toHaveValue('');
  });

  it('reads filters from the address and ignores values the API would refuse', async () => {
    signedIn();
    notificationsApi();
    renderNotificationPages(
      '/notifications/logs?status=BOGUS&recipient=ab&orderNumber=x&from=2026-12-24&page=0',
    );
    expect(await screen.findByText('7 notifications')).toBeInTheDocument();
    expect(requests).toContain('/admin/notifications/logs?from=2026-12-24&limit=25&page=1');
    expect(screen.getByLabelText('Status')).toHaveValue('');
  });

  it('opens the details with the attempt timeline and resends with a reason', async () => {
    signedIn();
    notificationsApi();
    const { user, location } = renderNotificationPages('/notifications/logs');
    const table = await screen.findByRole('table', { name: 'Notifications' });
    await user.click(
      within(within(table).getAllByRole('row')[1]!).getByRole('link', { name: /^Details/ }),
    );
    await waitFor(() => expect(location()).toBe(logPath(LOG_IDS.failedEmail)));

    const card = await detail();
    expect(card).toHaveTextContent('PROVIDER_TIMEOUT · The provider did not answer.');
    const attempts = within(card).getByRole('table', { name: 'Delivery attempts' });
    expect(within(attempts).getAllByRole('row')).toHaveLength(3);
    expect(within(attempts).getAllByText('Send attempt #2')).toHaveLength(1);

    const dialog = await openResend(user);
    expect(within(dialog).getByLabelText(/^channel/i)).toHaveValue('');
    await user.click(within(dialog).getByRole('button', { name: 'Resend' }));
    expect(
      await within(dialog).findByText('Write a reason of at least 3 characters.'),
    ).toBeVisible();
    expect(callsTo('POST', resendPath(LOG_IDS.failedEmail))).toHaveLength(0);

    await user.selectOptions(within(dialog).getByLabelText(/^channel/i), 'WHATSAPP');
    await user.type(within(dialog).getByLabelText(/^reason/i), '  Customer asked again ');
    await user.click(within(dialog).getByRole('button', { name: 'Resend' }));
    expect(
      await screen.findByText('Resend queued by WhatsApp. It shows in the log as a new row.'),
    ).toBeInTheDocument();
    expect(callsTo('POST', resendPath(LOG_IDS.failedEmail))[0]?.body).toEqual({
      reason: 'Customer asked again',
      channel: 'WHATSAPP',
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('28 notifications')).toBeInTheDocument();
  });

  it('says so when the same resend was already made a moment ago', async () => {
    signedIn();
    notificationsApi();
    const { user } = renderNotificationPages(logPath(LOG_IDS.failedEmail));
    for (const round of [1, 2]) {
      const dialog = await openResend(user);
      await user.type(within(dialog).getByLabelText(/^reason/i), `Try ${round}`);
      await user.click(within(dialog).getByRole('button', { name: 'Resend' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    }
    expect(
      await screen.findByText(
        'This notification was already resent in the last minute, so nothing new was sent.',
      ),
    ).toBeInTheDocument();
    expect(callsTo('POST', resendPath(LOG_IDS.failedEmail))[1]?.body).toEqual({ reason: 'Try 2' });
  });

  it('shows the daily limit and the consent refusal in the dialog', async () => {
    signedIn();
    notificationsApi();
    const limited = renderNotificationPages(logPath(LOG_IDS.limited));
    let dialog = await openResend(limited.user);
    await limited.user.type(within(dialog).getByLabelText(/^reason/i), 'Once more');
    await limited.user.click(within(dialog).getByRole('button', { name: 'Resend' }));
    expect(
      await within(dialog).findByText('This notification was already resent 3 times today.'),
    ).toBeVisible();
    limited.unmount();

    const optedOut = renderNotificationPages(logPath(LOG_IDS.optedOut));
    dialog = await openResend(optedOut.user);
    await optedOut.user.selectOptions(within(dialog).getByLabelText(/^channel/i), 'WHATSAPP');
    await optedOut.user.type(within(dialog).getByLabelText(/^reason/i), 'Try WhatsApp');
    await optedOut.user.click(within(dialog).getByRole('button', { name: 'Resend' }));
    const channel = within(dialog).getByLabelText(/^channel/i);
    await waitFor(() => expect(channel).toHaveAttribute('aria-invalid', 'true'));
    expect(channel).toHaveAccessibleDescription('The recipient has not opted in to this channel.');
  });

  it('reloads the log when the status changed meanwhile', async () => {
    signedIn();
    const { logs } = notificationsApi();
    const { user } = renderNotificationPages(logPath(LOG_IDS.failedEmail));
    const dialog = await openResend(user);
    logs.find((l) => l.id === LOG_IDS.failedEmail)!.status = 'QUEUED';
    await user.type(within(dialog).getByLabelText(/^reason/i), 'Customer asked');
    await user.click(within(dialog).getByRole('button', { name: 'Resend' }));
    expect(await screen.findByText(/This notification changed meanwhile/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      await within(await detail()).findByText('Only failed or sent notifications can be resent.'),
    ).toBeVisible();
  });

  it('never offers a resend for one-time links or unfinished notifications', async () => {
    signedIn();
    notificationsApi();
    const reset = renderNotificationPages(logPath(LOG_IDS.resetLink));
    const card = await detail();
    expect(within(card).queryByRole('button', { name: 'Resend' })).not.toBeInTheDocument();
    expect(card).toHaveTextContent('This kind of message cannot be resent.');
    reset.unmount();

    renderNotificationPages(logPath(LOG_IDS.queued));
    const queued = await detail();
    expect(queued).toHaveTextContent('Only failed or sent notifications can be resent.');
    expect(within(queued).getByText('No attempts yet.')).toBeInTheDocument();
  });

  it('is read-only without notifications.update and links only with permissions', async () => {
    signedIn(catalogManager, ['notifications.view']);
    notificationsApi();
    renderNotificationPages(logPath(LOG_IDS.failedEmail));
    const card = await detail();
    expect(within(card).queryByRole('button', { name: 'Resend' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View order' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View customer' })).not.toBeInTheDocument();
  });

  it('says when the open notification is not on this page', async () => {
    signedIn();
    notificationsApi();
    renderNotificationPages(logPath(LOG_IDS.unknown));
    expect(
      await screen.findByText(/That notification is not on this page of the log/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Notification details' })).toBeNull();
  });
});
