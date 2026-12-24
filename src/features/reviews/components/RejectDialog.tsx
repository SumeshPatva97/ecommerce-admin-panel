import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { CheckboxField } from '@/components/ui/Field';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { isNotFound } from '@/lib/apiClient';
import { applyApiError, type FormProblem } from '@/lib/forms';

import { rejectReview } from '../api';
import { GONE_MESSAGE, isStaleReview, STALE_MESSAGE, type ReviewNotice } from '../labels';
import { rejectSchema, type RejectValues } from '../schemas';
import type { AdminReview } from '../types';

type Props = {
  review: AdminReview;
  refresh: () => Promise<unknown>;
  onDone: (notice: ReviewNotice) => void;
  onClose: () => void;
};

/**
 * Reject with a reason (kept in the audit log). The safe button has the focus; while the request
 * runs both buttons are disabled. A 409 or 404 reloads the list and closes the dialog.
 */
export function RejectDialog({ review, refresh, onDone, onClose }: Props) {
  const withReauth = useReauth();
  const ref = useRef<HTMLDialogElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const reasonId = useId();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RejectValues>({
    resolver: zodResolver(rejectSchema),
    defaultValues: { reason: '', shareWithCustomer: false },
  });

  useEffect(() => {
    const dialog = ref.current;
    if (dialog !== null && !dialog.open) dialog.showModal();
    backRef.current?.focus();
  }, []);

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      await withReauth(() =>
        rejectReview(review.id, {
          reason: values.reason.trim(),
          shareWithCustomer: values.shareWithCustomer,
        }),
      );
      await refresh().catch(() => undefined);
      onDone({ tone: 'success', text: 'Review rejected. It is not shown on the store.' });
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      if (isStaleReview(error) || isNotFound(error)) {
        await refresh().catch(() => undefined);
        onDone({ tone: 'error', text: isNotFound(error) ? GONE_MESSAGE : STALE_MESSAGE });
        return;
      }
      setProblem(applyApiError(error, setError, ['reason', 'shareWithCustomer']));
    }
  });

  const reasonError = errors.reason?.message;
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!isSubmitting) onClose();
      }}
      className="w-full max-w-lg rounded-sm border border-line-200 bg-white p-6 shadow-2 backdrop:bg-ink-900/40"
    >
      <form onSubmit={(event) => void submit(event)} noValidate>
        <h2 id={titleId} className="text-2xl">
          Reject this review?
        </h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-600">
          <li>It is not shown on the store.</li>
          <li>If it was approved, the product rating is worked out again without it.</li>
          <li>You can approve it later.</li>
        </ul>
        <FormAlert problem={problem} className="mt-4" />
        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor={reasonId} className="mb-1.5 block text-sm font-medium text-ink-900">
              Reason
            </label>
            <textarea
              id={reasonId}
              rows={3}
              maxLength={300}
              required
              aria-invalid={reasonError !== undefined ? true : undefined}
              aria-describedby={`${reasonId}-hint${reasonError !== undefined ? ` ${reasonId}-error` : ''}`}
              className="w-full rounded-sm border border-line-400 bg-white p-3 text-base"
              {...register('reason')}
            />
            <p id={`${reasonId}-hint`} className="mt-1.5 text-[13px] text-ink-600">
              Kept in the audit log.
            </p>
            {reasonError !== undefined && (
              <p id={`${reasonId}-error`} className="mt-1.5 text-[13px] text-danger-600">
                {reasonError}
              </p>
            )}
          </div>
          <CheckboxField
            label="The reason may be shared with the customer"
            {...register('shareWithCustomer')}
          />
          <p className="-mt-2 text-[13px] text-ink-600">
            Saved with the decision. The store does not send it to the customer yet.
          </p>
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button ref={backRef} variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Go back
          </Button>
          <Button type="submit" variant="danger" disabled={isSubmitting}>
            {isSubmitting ? 'Working…' : 'Reject review'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
