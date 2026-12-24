import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { ReauthCancelled } from '@/features/auth';
import { toProblem, type FormProblem } from '@/lib/forms';

type Props = {
  title: string;
  /** What will happen, in a short list (ADMIN_SITEMAP.md §4 "Confirm modal"). */
  consequences: ReactNode[];
  confirmLabel: string;
  /** Asks for a reason that goes into the audit log. */
  withReason?: boolean;
  danger?: boolean;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
};

/**
 * Confirmation of a destructive or side-effect action. The safe button has the focus; the action
 * runs on confirm and the dialog closes only when it succeeded.
 */
export function ConfirmDialog({
  title,
  consequences,
  confirmLabel,
  withReason = false,
  danger = false,
  onConfirm,
  onClose,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const reasonId = useId();
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog !== null && !dialog.open) dialog.showModal();
    cancelRef.current?.focus();
  }, []);

  const confirm = async () => {
    if (withReason && reason.trim() === '') {
      setReasonError('Give a reason; it is kept in the audit log.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await onConfirm(reason.trim());
      onClose();
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) setProblem(toProblem(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="w-full max-w-md rounded-sm border border-line-200 bg-white p-6 shadow-2 backdrop:bg-ink-900/40"
    >
      <h2 id={titleId} className="text-2xl">
        {title}
      </h2>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-600">
        {consequences.map((line, index) => (
          <li key={index}>{line}</li>
        ))}
      </ul>
      <FormAlert problem={problem} className="mt-4" />
      {withReason && (
        <div className="mt-4">
          <label htmlFor={reasonId} className="mb-1.5 block text-sm font-medium text-ink-900">
            Reason
          </label>
          <textarea
            id={reasonId}
            value={reason}
            maxLength={500}
            rows={3}
            aria-invalid={reasonError !== null ? true : undefined}
            aria-describedby={reasonError !== null ? `${reasonId}-error` : undefined}
            onChange={(event) => {
              setReason(event.target.value);
              setReasonError(null);
            }}
            className="w-full rounded-sm border border-line-400 bg-white p-3 text-base"
          />
          {reasonError !== null && (
            <p id={`${reasonId}-error`} className="mt-1.5 text-[13px] text-danger-600">
              {reasonError}
            </p>
          )}
        </div>
      )}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button ref={cancelRef} variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button
          variant={danger ? 'danger' : 'primary'}
          onClick={() => void confirm()}
          disabled={busy}
        >
          {busy ? 'Working…' : confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
