import {
  useEffect,
  useId,
  useRef,
  type FormEventHandler,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes,
} from 'react';

import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import type { FormProblem } from '@/lib/forms';

import { STATUS_LABELS, STATUS_TONES, TEMPLATE_STATUS_LABELS } from '../labels';
import type { NotificationStatus, TemplateStatus } from '../types';

/** A message at the top of a page after an action. */
export type Notice = { tone: 'success' | 'error'; text: string } | null;

export function NotificationStatusBadge({ status }: { status: NotificationStatus }) {
  return <Badge tone={STATUS_TONES[status] ?? 'muted'}>{STATUS_LABELS[status] ?? status}</Badge>;
}

export function TemplateStatusBadge({ status }: { status: TemplateStatus }) {
  return (
    <Badge tone={status === 'ACTIVE' ? 'ok' : 'muted'}>{TEMPLATE_STATUS_LABELS[status]}</Badge>
  );
}

/** Label / value rows of a card. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-ink-600">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

type TextAreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> & {
  label: string;
  error?: string;
  hint?: ReactNode;
  mono?: boolean;
  ref?: Ref<HTMLTextAreaElement>;
};

/** A labelled textarea with hint and error wired up, matching `TextField` (components/ui). */
export function TextAreaField({
  label,
  error,
  hint,
  className,
  required,
  mono = false,
  rows = 3,
  ...textarea
}: TextAreaProps) {
  const id = useId();
  const describedBy =
    [hint !== undefined ? `${id}-hint` : null, error !== undefined ? `${id}-error` : null]
      .filter((value) => value !== null)
      .join(' ') || undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink-900">
        {label}
        {required !== true && <span className="ml-1 font-normal text-ink-600">(optional)</span>}
      </label>
      <textarea
        id={id}
        rows={rows}
        required={required}
        aria-invalid={error !== undefined ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          'w-full rounded-sm border bg-white p-3 text-ink-900 disabled:bg-stone-100',
          mono ? 'font-mono text-sm' : 'font-body text-base',
          error !== undefined ? 'border-danger-600' : 'border-line-400',
        )}
        {...textarea}
      />
      {hint !== undefined && (
        <p id={`${id}-hint`} className="mt-1.5 text-[13px] text-ink-600">
          {hint}
        </p>
      )}
      {error !== undefined && (
        <p id={`${id}-error`} className="mt-1.5 text-[13px] text-danger-600">
          {error}
        </p>
      )}
    </div>
  );
}

type DialogProps = {
  title: string;
  consequences: ReactNode[];
  submitLabel: string;
  problem: FormProblem | null;
  busy: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  onClose: () => void;
  children?: ReactNode;
};

/**
 * A modal form laid out like `ConfirmDialog` (components/admin), with fields of its own. The safe
 * button has the focus; while the request runs both buttons are disabled (no double submit).
 */
export function FormDialog({
  title,
  consequences,
  submitLabel,
  problem,
  busy,
  onSubmit,
  onClose,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog !== null && !dialog.open) dialog.showModal();
    backRef.current?.focus();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="w-full max-w-lg rounded-sm border border-line-200 bg-white p-6 shadow-2 backdrop:bg-ink-900/40"
    >
      <form onSubmit={onSubmit} noValidate>
        <h2 id={titleId} className="text-2xl">
          {title}
        </h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-600">
          {consequences.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
        <FormAlert problem={problem} className="mt-4" />
        {children !== undefined && <div className="mt-4 space-y-4">{children}</div>}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button ref={backRef} variant="secondary" onClick={onClose} disabled={busy}>
            Go back
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Working…' : submitLabel}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
