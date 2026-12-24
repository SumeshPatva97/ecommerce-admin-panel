import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { SelectField } from '@/components/ui/Field';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { isApiError } from '@/lib/apiClient';
import { applyApiError, type FormProblem } from '@/lib/forms';

import { resendNotification } from '../api';
import { useLogCache } from '../hooks';
import { CHANNEL_LABELS, channelLabel } from '../labels';
import { resendSchema, type ResendValues } from '../schemas';
import { SENDABLE_CHANNELS, type NotificationLog } from '../types';
import { FormDialog, TextAreaField, type Notice } from './Bits';

const STALE_MESSAGE =
  'This notification changed meanwhile. The log is up to date now; check it and try again.';

const hasCode = (error: unknown, code: string): boolean =>
  isApiError(error) && error.details.some((detail) => detail.code === code);

type Props = {
  log: NotificationLog;
  onDone: (notice: Notice) => void;
  onClose: () => void;
};

/**
 * Resend with a reason (audited). The API re-checks consent and the address, allows 3 resends a
 * day and answers a repeat within a minute with the earlier resend. A 409 means the status moved
 * on: the log is reloaded and the page says so.
 */
export function ResendDialog({ log, onDone, onClose }: Props) {
  const withReauth = useReauth();
  const cache = useLogCache();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResendValues>({
    resolver: zodResolver(resendSchema),
    defaultValues: { channel: '', reason: '' },
  });
  const others = SENDABLE_CHANNELS.filter((c) => c !== log.channel);

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const result = await withReauth(() =>
        resendNotification(log.id, {
          reason: values.reason.trim(),
          ...(values.channel !== '' ? { channel: values.channel } : {}),
        }),
      );
      await cache.refresh().catch(() => undefined);
      onDone({
        tone: 'success',
        text: result.replayed
          ? 'This notification was already resent in the last minute, so nothing new was sent.'
          : `Resend queued by ${channelLabel(result.channel)}. It shows in the log as a new row.`,
      });
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      if (isApiError(error) && error.status === 409) {
        await cache.refresh().catch(() => undefined);
        onDone({ tone: 'error', text: STALE_MESSAGE });
        return;
      }
      if (isApiError(error) && error.status === 429 && hasCode(error, 'RESEND_LIMIT')) {
        setProblem({ message: error.message, requestId: null });
        return;
      }
      setProblem(applyApiError(error, setError, ['reason', 'channel']));
    }
  });

  return (
    <FormDialog
      title="Resend this notification?"
      consequences={[
        'A new message is sent with the same content.',
        'On the same channel it goes to the same address; on another channel, to the address saved on the account.',
        'Customers who turned a channel off get nothing. At most 3 resends a day.',
      ]}
      submitLabel="Resend"
      problem={problem}
      busy={isSubmitting}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
    >
      <SelectField
        label="Channel"
        required
        error={errors.channel?.message}
        {...register('channel')}
      >
        <option value="">Same channel ({channelLabel(log.channel)})</option>
        {others.map((c) => (
          <option key={c} value={c}>
            {CHANNEL_LABELS[c]}
          </option>
        ))}
      </SelectField>
      <TextAreaField
        label="Reason"
        required
        maxLength={500}
        hint="Kept in the audit log."
        error={errors.reason?.message}
        {...register('reason')}
      />
    </FormDialog>
  );
}
