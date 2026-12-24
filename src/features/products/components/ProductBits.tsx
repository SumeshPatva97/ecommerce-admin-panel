import { useId, type ReactNode, type Ref, type TextareaHTMLAttributes } from 'react';

import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { cn } from '@/lib/cn';

import { PRODUCT_STATUS_LABELS, type ProductStatus } from '../types';

const STATUS_TONES: Record<ProductStatus, BadgeTone> = {
  DRAFT: 'info',
  ACTIVE: 'ok',
  INACTIVE: 'warn',
  ARCHIVED: 'muted',
};

export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{PRODUCT_STATUS_LABELS[status]}</Badge>;
}

type TextAreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> & {
  label: string;
  error?: string;
  hint?: ReactNode;
  ref?: Ref<HTMLTextAreaElement>;
};

/** A labelled textarea with hint and error wired up, matching `TextField` (components/ui). */
export function TextAreaField({
  label,
  error,
  hint,
  className,
  required,
  rows = 4,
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
          'w-full rounded-sm border bg-white p-3 font-body text-base text-ink-900 disabled:bg-stone-100',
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

/** Warnings the API returned with a successful save (e.g. "Add at least one image"). */
export function WarningList({
  warnings,
}: {
  warnings: readonly { code: string; message: string }[];
}) {
  if (warnings.length === 0) return null;
  return (
    <ul className="mt-2 list-disc space-y-1 pl-5">
      {warnings.map((warning) => (
        <li key={`${warning.code}-${warning.message}`}>{warning.message}</li>
      ))}
    </ul>
  );
}

export type Notice = { tone: 'success' | 'error' | 'info'; text: string } | null;
