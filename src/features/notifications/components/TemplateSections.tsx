import type { ReactNode } from 'react';

import { Card } from '@/components/admin/Layout';
import { formatDateTime } from '@/lib/dates';

import { approvalLabel, channelLabel, eventLabel } from '../labels';
import type { NotificationTemplate } from '../types';
import { Facts } from './Bits';
import { EmailPreview, PlainTextBody } from './TemplatePreview';

/** Event, channel, language, version and (WhatsApp) the provider mapping. */
export function TemplateFactsCard({ template: t }: { template: NotificationTemplate }) {
  const rows: [string, ReactNode][] = [
    ['Event', eventLabel(t.event)],
    ['Channel', channelLabel(t.channel)],
    ['Language', t.locale],
    ['Version', t.version],
    ['Last changed', formatDateTime(t.updatedAt)],
  ];
  if (t.channel === 'WHATSAPP') {
    rows.push(
      ['Approved template', t.providerTemplateName ?? 'Not set'],
      ['Template language', t.whatsappLanguage ?? 'Not set'],
      ['Approval status', approvalLabel(t.approvalStatus)],
      [
        'Parameter order',
        t.variableOrder.length === 0
          ? 'Not set'
          : t.variableOrder.map((name, i) => `{{${i + 1}}} = ${name}`).join(', '),
      ],
    );
  }
  return (
    <Card title="Details">
      <Facts rows={rows} />
    </Card>
  );
}

/** The placeholders this event allows; anything else is refused on save. */
export function VariablesCard({ template }: { template: NotificationTemplate }) {
  return (
    <Card title="Variables">
      <p className="mb-3 text-sm text-ink-600">Only these placeholders can be used.</p>
      <ul aria-label="Allowed variables" className="flex flex-wrap gap-2">
        {template.variables.map((name) => (
          <li key={name}>
            <code className="rounded-sm bg-stone-100 px-2 py-1 text-[13px]">{`{{${name}}}`}</code>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** What is saved now: an email as a safe preview plus its source, WhatsApp as plain text. */
export function ContentCard({ template: t }: { template: NotificationTemplate }) {
  if (t.channel !== 'EMAIL') {
    return (
      <Card title="Content">
        <PlainTextBody text={t.bodyTemplate} label="Message text" />
      </Card>
    );
  }
  return (
    <Card title="Content">
      <EmailPreview subject={t.subject ?? ''} body={t.bodyTemplate ?? ''} />
      <details className="mt-4">
        <summary className="min-h-11 cursor-pointer py-2 text-sm text-wine-700">
          Show the HTML source
        </summary>
        <PlainTextBody text={t.bodyTemplate} label="HTML source" />
      </details>
    </Card>
  );
}

/** Alternative texts for special cases (for example cash on delivery). Read-only here. */
export function VariantsCard({ template: t }: { template: NotificationTemplate }) {
  const entries = Object.entries(t.variants);
  if (entries.length === 0) return null;
  return (
    <Card title="Variants">
      <p className="mb-3 text-sm text-ink-600">
        Used instead of the main text in special cases. They cannot be edited here yet.
      </p>
      <ul className="space-y-4">
        {entries.map(([key, v]) => (
          <li
            key={key}
            className="border-t border-line-200 pt-3 text-sm first:border-t-0 first:pt-0"
          >
            <p className="font-medium">{key}</p>
            {v.subject !== undefined && <p>Subject: {v.subject}</p>}
            {v.whatsappTemplateName !== undefined && (
              <p>Approved template: {v.whatsappTemplateName}</p>
            )}
            {v.order !== undefined && v.order.length > 0 && (
              <p>Parameter order: {v.order.join(', ')}</p>
            )}
            {v.body !== undefined && <PlainTextBody text={v.body} label={`${key} text`} />}
          </li>
        ))}
      </ul>
    </Card>
  );
}
