/**
 * Forms of the notification screens, mirroring ecommerce-api `UpdateTemplateBody` and
 * `ResendBody` (notifications.schemas.ts) and the channel rules of notifications.admin.ts: an
 * email template edits its subject and body; a WhatsApp template only its provider mapping. The
 * API stays the judge (its field errors are shown with `applyApiError`).
 */
import { z } from 'zod';

import { unknownPlaceholders } from './placeholders';
import {
  APPROVAL_STATUSES,
  TEMPLATE_STATUSES,
  type ApprovalStatus,
  type NotificationTemplate,
  type UpdateTemplateBody,
} from './types';

const PROVIDER_NAME = /^[a-z0-9_]{1,100}$/;
const LANGUAGE = /^[a-z]{2}(_[A-Z]{2})?$/;
const MAX_ORDER = 10;

export type TemplateValues = {
  name: string;
  subject: string;
  bodyTemplate: string;
  providerTemplateName: string;
  whatsappLanguage: string;
  approvalStatus: string;
  /** Placeholder names separated by commas, e.g. "firstName, orderNumber". */
  variableOrder: string;
  status: (typeof TEMPLATE_STATUSES)[number];
};

export const TEMPLATE_FIELDS = [
  'name',
  'subject',
  'bodyTemplate',
  'providerTemplateName',
  'whatsappLanguage',
  'approvalStatus',
  'variableOrder',
  'status',
] as const satisfies readonly (keyof TemplateValues)[];

export const parseOrder = (text: string): string[] =>
  text
    .split(/[\s,]+/)
    .map((name) => name.trim())
    .filter((name) => name !== '');

export function templateDefaults(t: NotificationTemplate): TemplateValues {
  return {
    name: t.name,
    subject: t.subject ?? '',
    bodyTemplate: t.bodyTemplate ?? '',
    providerTemplateName: t.providerTemplateName ?? '',
    whatsappLanguage: t.whatsappLanguage ?? '',
    approvalStatus: t.approvalStatus ?? '',
    variableOrder: t.variableOrder.join(', '),
    status: t.status,
  };
}

const unknownMessage = (unknown: string[]) =>
  `Unknown variables: ${unknown.join(', ')}. Use only the variables listed.`;

export function templateSchema(t: NotificationTemplate) {
  const allowed = t.variables;
  const isEmail = t.channel === 'EMAIL';
  return z
    .object({
      name: z
        .string()
        .trim()
        .min(2, 'Use at least 2 characters.')
        .max(120, 'At most 120 characters.'),
      subject: z.string().max(255, 'At most 255 characters.'),
      bodyTemplate: z.string().max(100_000, 'At most 100,000 characters.'),
      providerTemplateName: z.string(),
      whatsappLanguage: z.string(),
      approvalStatus: z.string(),
      variableOrder: z.string(),
      status: z.enum(TEMPLATE_STATUSES),
    })
    .superRefine((v, ctx) => {
      const issue = (path: keyof TemplateValues, message: string) =>
        ctx.addIssue({ code: 'custom', path: [path], message });
      if (isEmail) {
        for (const [field, original, empty] of [
          ['subject', t.subject, 'Enter a subject.'],
          ['bodyTemplate', t.bodyTemplate, 'Enter the message.'],
        ] as const) {
          const value = v[field].trim();
          if (value === '') {
            if (original !== null) issue(field, empty);
            continue;
          }
          const unknown = unknownPlaceholders(value, allowed);
          if (unknown.length > 0) issue(field, unknownMessage(unknown));
        }
        return;
      }
      const name = v.providerTemplateName.trim();
      if (name === '' ? t.providerTemplateName !== null : !PROVIDER_NAME.test(name)) {
        issue('providerTemplateName', 'Use lowercase letters, digits and underscores only.');
      }
      const language = v.whatsappLanguage.trim();
      if (language === '' ? t.whatsappLanguage !== null : !LANGUAGE.test(language)) {
        issue('whatsappLanguage', 'Use a language code such as en or en_US.');
      }
      if (v.approvalStatus === '' && t.approvalStatus !== null) {
        issue('approvalStatus', 'Choose an approval status.');
      }
      const order = parseOrder(v.variableOrder);
      if (order.length > MAX_ORDER) {
        issue('variableOrder', `At most ${MAX_ORDER} variables.`);
      } else {
        const unknown = order.filter((n) => !allowed.includes(n));
        if (unknown.length > 0) issue('variableOrder', unknownMessage(unknown));
      }
    });
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

const isApproval = (value: string): value is ApprovalStatus =>
  (APPROVAL_STATUSES as readonly string[]).includes(value);

/** The PATCH body: only fields that differ from the loaded template and apply to its channel. */
export function templatePatch(t: NotificationTemplate, v: TemplateValues): UpdateTemplateBody {
  const patch: UpdateTemplateBody = {};
  const name = v.name.trim();
  if (name !== t.name) patch.name = name;
  if (v.status !== t.status) patch.status = v.status;
  if (t.channel === 'EMAIL') {
    const subject = v.subject.trim();
    if (subject !== '' && subject !== t.subject) patch.subject = subject;
    const body = v.bodyTemplate.trim();
    if (body !== '' && body !== (t.bodyTemplate ?? '').trim()) patch.bodyTemplate = body;
    return patch;
  }
  const provider = v.providerTemplateName.trim();
  if (provider !== '' && provider !== t.providerTemplateName) {
    patch.providerTemplateName = provider;
  }
  const language = v.whatsappLanguage.trim();
  if (language !== '' && language !== t.whatsappLanguage) patch.whatsappLanguage = language;
  if (isApproval(v.approvalStatus) && v.approvalStatus !== t.approvalStatus) {
    patch.approvalStatus = v.approvalStatus;
  }
  const order = parseOrder(v.variableOrder);
  if (!sameList(order, t.variableOrder)) patch.variableOrder = order;
  return patch;
}

export const resendSchema = z.object({
  channel: z.enum(['', 'EMAIL', 'WHATSAPP']),
  reason: z
    .string()
    .trim()
    .min(3, 'Write a reason of at least 3 characters.')
    .max(500, 'At most 500 characters.'),
});
export type ResendValues = z.infer<typeof resendSchema>;
