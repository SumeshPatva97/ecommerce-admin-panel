import { useId, type ReactNode, type Ref, type TextareaHTMLAttributes } from 'react';

import { cn } from '@/lib/cn';

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> & {
  label: string;
  error?: string;
  hint?: ReactNode;
  ref?: Ref<HTMLTextAreaElement>;
};

/** A labelled multi-line input, wired like `TextField` (hint and error described-by). */
export function TextAreaField({ label, error, hint, className, required, ...area }: Props) {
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
        required={required}
        aria-invalid={error !== undefined ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          'w-full rounded-sm border bg-white p-3 font-mono text-sm text-ink-900 disabled:bg-stone-100',
          error !== undefined ? 'border-danger-600' : 'border-line-400',
        )}
        {...area}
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
