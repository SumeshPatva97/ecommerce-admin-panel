import { useState } from 'react';
import { Link } from 'react-router';

import { Card, TableWrap, td, th } from '@/components/admin/Layout';
import { Button } from '@/components/ui/Button';
import { formatDateTime } from '@/lib/dates';
import { usePermission } from '@/lib/permissions';

import {
  ATTEMPT_TYPE_LABELS,
  canResend,
  channelLabel,
  eventLabel,
  NOT_RESENDABLE,
  STAFF_EVENTS,
} from '../labels';
import type { NotificationLog } from '../types';
import { Facts, NotificationStatusBadge, type Notice } from './Bits';
import { ResendDialog } from './ResendDialog';

/** Links from a log row to its order and its customer, each only with that page's permission. */
export function LogLinks({ log }: { log: NotificationLog }) {
  const canOrders = usePermission('orders.view');
  const canCustomers = usePermission('customers.view');
  const orderId = log.entity.type === 'ORDER' ? log.entity.id : null;
  const customerId = STAFF_EVENTS.has(log.event) ? null : log.recipientUserId;
  const links = [
    canOrders && orderId !== null ? (
      <Link key="order" to={`/orders/${orderId}`}>
        View order
      </Link>
    ) : null,
    canCustomers && customerId !== null ? (
      <Link key="customer" to={`/customers/${customerId}`}>
        View customer
      </Link>
    ) : null,
  ].filter((link) => link !== null);
  if (links.length === 0) return <span className="text-ink-600">—</span>;
  return <span className="flex flex-wrap gap-x-3">{links}</span>;
}

function whyNoResend(log: NotificationLog): string | null {
  if (NOT_RESENDABLE.has(log.event)) {
    return 'This kind of message cannot be resent. Customers ask for a fresh link or code themselves.';
  }
  if (log.status !== 'FAILED' && log.status !== 'SENT') {
    return 'Only failed or sent notifications can be resent.';
  }
  return null;
}

type Props = {
  log: NotificationLog;
  closeHref: string;
  /** Link to another notification of this page (the original of a resend). */
  hrefFor: (notificationId: string) => string;
  onNotice: (notice: Notice) => void;
};

/**
 * One notification with its attempt and provider timeline (there is no single-log endpoint: the
 * list already carries everything). Resend for staff with `notifications.update`.
 */
export function LogDetail({ log, closeHref, hrefFor, onNotice }: Props) {
  const canUpdate = usePermission('notifications.update');
  const [resending, setResending] = useState(false);
  const reason = whyNoResend(log);

  return (
    <Card
      title="Notification details"
      className="mb-6"
      actions={
        <Link to={closeHref} className="inline-flex min-h-11 items-center text-sm">
          Close details
        </Link>
      }
    >
      <Facts
        rows={[
          ['Event', eventLabel(log.event)],
          ['Channel', channelLabel(log.channel)],
          ['Recipient', log.recipient === '' ? '—' : log.recipient],
          ['Status', <NotificationStatusBadge key="s" status={log.status} />],
          ['Attempts', log.attemptCount],
          ['Next attempt', log.nextAttemptAt === null ? '—' : formatDateTime(log.nextAttemptAt)],
          ['Provider message ID', log.providerMessageId ?? '—'],
          [
            'Last error',
            log.lastError === null
              ? '—'
              : [log.lastError.code, log.lastError.message].filter(Boolean).join(' · '),
          ],
          [
            'Resend of',
            log.resendOfId === null ? (
              '—'
            ) : (
              <Link key="r" to={hrefFor(log.resendOfId)}>
                Original notification
              </Link>
            ),
          ],
          ['Created', formatDateTime(log.createdAt)],
          ['Updated', formatDateTime(log.updatedAt)],
          ['Related', <LogLinks key="l" log={log} />],
        ]}
      />
      <h3 className="mb-3 mt-6 text-lg">Timeline</h3>
      {log.attempts.length === 0 ? (
        <p className="text-sm text-ink-600">No attempts yet.</p>
      ) : (
        <TableWrap label="Delivery attempts">
          <thead>
            <tr>
              <th className={th}>Time</th>
              <th className={th}>Step</th>
              <th className={th}>Status</th>
              <th className={th}>Provider status</th>
              <th className={th}>Error</th>
            </tr>
          </thead>
          <tbody>
            {log.attempts.map((a, index) => (
              <tr key={`${a.at}-${index}`}>
                <td className={td}>{formatDateTime(a.at)}</td>
                <td className={td}>
                  {ATTEMPT_TYPE_LABELS[a.type] ?? a.type}
                  {a.attemptNo > 0 && ` #${a.attemptNo}`}
                </td>
                <td className={td}>
                  <NotificationStatusBadge status={a.status} />
                </td>
                <td className={td}>{a.providerStatus ?? '—'}</td>
                <td className={td}>
                  {[a.errorCode, a.errorMessage].filter(Boolean).join(' · ') || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      {canUpdate && (
        <div className="mt-6">
          {canResend(log) ? (
            <Button
              size="sm"
              onClick={() => {
                onNotice(null);
                setResending(true);
              }}
            >
              Resend
            </Button>
          ) : (
            <p className="text-sm text-ink-600">{reason}</p>
          )}
        </div>
      )}
      {resending && (
        <ResendDialog
          log={log}
          onClose={() => setResending(false)}
          onDone={(notice) => {
            setResending(false);
            onNotice(notice);
          }}
        />
      )}
    </Card>
  );
}
