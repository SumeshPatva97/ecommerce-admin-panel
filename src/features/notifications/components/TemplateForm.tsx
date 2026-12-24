import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { Card } from '@/components/admin/Layout';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { isNotFound } from '@/lib/apiClient';
import { applyApiError, type FormProblem } from '@/lib/forms';

import { updateTemplate } from '../api';
import { useTemplateCache } from '../hooks';
import { APPROVAL_LABELS, TEMPLATE_STATUS_LABELS } from '../labels';
import {
  TEMPLATE_FIELDS,
  templateDefaults,
  templatePatch,
  templateSchema,
  type TemplateValues,
} from '../schemas';
import { APPROVAL_STATUSES, TEMPLATE_STATUSES, type NotificationTemplate } from '../types';
import { TextAreaField, type Notice } from './Bits';
import { EmailPreview } from './TemplatePreview';

const STALE_MESSAGE =
  'Someone else changed this template meanwhile. The latest version is shown now; make your change again.';
const GONE_MESSAGE = 'This template no longer exists.';

type Props = { template: NotificationTemplate; onNotice: (notice: Notice) => void };

/**
 * Edit form for staff with `notifications.update`. Only changed fields are sent. The API keeps no
 * edit lock on templates, so the form first re-reads the template: when it changed since the page
 * was loaded, nothing is saved and the latest version is shown. Remount it (key) after a save.
 */
export function TemplateForm({ template, onNotice }: Props) {
  const withReauth = useReauth();
  const cache = useTemplateCache();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [preview, setPreview] = useState(false);
  const isEmail = template.channel === 'EMAIL';
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<TemplateValues>({
    resolver: zodResolver(templateSchema(template)),
    defaultValues: templateDefaults(template),
  });
  const [subject, body] = useWatch({ control, name: ['subject', 'bodyTemplate'] });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const patch = templatePatch(template, values);
    if (Object.keys(patch).length === 0) {
      setProblem({ message: 'Nothing has changed.', requestId: null });
      return;
    }
    try {
      const fresh = await cache.fetchFresh(template.id);
      if (fresh === null) {
        onNotice({ tone: 'error', text: GONE_MESSAGE });
        return;
      }
      if (fresh.updatedAt !== template.updatedAt) {
        onNotice({ tone: 'error', text: STALE_MESSAGE });
        return;
      }
      const saved = await withReauth(() => updateTemplate(template.id, patch));
      cache.saved(saved);
      onNotice({ tone: 'success', text: `Template saved. Version ${saved.version}.` });
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      if (isNotFound(error)) {
        onNotice({ tone: 'error', text: GONE_MESSAGE });
        return;
      }
      setProblem(applyApiError(error, setError, TEMPLATE_FIELDS));
    }
  });

  return (
    <form onSubmit={(event) => void submit(event)} noValidate aria-label="Edit template">
      <Card title="Edit template">
        <FormAlert problem={problem} className="mb-4" />
        <div className="space-y-4">
          <TextField
            label="Name"
            required
            maxLength={120}
            error={errors.name?.message}
            {...register('name')}
          />
          {isEmail ? (
            <>
              <TextField
                label="Subject"
                required={template.subject !== null}
                maxLength={255}
                error={errors.subject?.message}
                {...register('subject')}
              />
              <TextAreaField
                label="Message (HTML)"
                required={template.bodyTemplate !== null}
                mono
                rows={14}
                hint="Write placeholders as {{firstName}}. Unsafe HTML is removed when you save."
                error={errors.bodyTemplate?.message}
                {...register('bodyTemplate')}
              />
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-expanded={preview}
                  onClick={() => setPreview((open) => !open)}
                >
                  {preview ? 'Hide preview' : 'Show preview'}
                </Button>
                {preview && (
                  <div className="mt-3">
                    <EmailPreview subject={subject} body={body} />
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-ink-600">
                WhatsApp text must match the template approved by the provider, so it cannot be
                edited here. Map it to the approved template instead.
              </p>
              <TextField
                label="Approved template name"
                required={template.providerTemplateName !== null}
                maxLength={100}
                hint="As registered with the provider, e.g. order_shipped_v1."
                error={errors.providerTemplateName?.message}
                {...register('providerTemplateName')}
              />
              <TextField
                label="Template language"
                required={template.whatsappLanguage !== null}
                maxLength={5}
                hint="For example en or en_US."
                error={errors.whatsappLanguage?.message}
                {...register('whatsappLanguage')}
              />
              <SelectField
                label="Approval status"
                required={template.approvalStatus !== null}
                error={errors.approvalStatus?.message}
                {...register('approvalStatus')}
              >
                {template.approvalStatus === null && <option value="">Not set</option>}
                {APPROVAL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {APPROVAL_LABELS[s]}
                  </option>
                ))}
              </SelectField>
              <TextField
                label="Parameter order"
                hint="Variables for {{1}}, {{2}} and so on, separated by commas. At most 10."
                error={errors.variableOrder?.message}
                {...register('variableOrder')}
              />
            </>
          )}
          <SelectField
            label="Status"
            required
            error={errors.status?.message}
            {...register('status')}
          >
            {TEMPLATE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TEMPLATE_STATUS_LABELS[s]}
              </option>
            ))}
          </SelectField>
          <p className="-mt-2 text-[13px] text-ink-600">
            An inactive template is not used for sending.
          </p>
        </div>
        <div className="mt-6 flex justify-end">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </Card>
    </form>
  );
}
