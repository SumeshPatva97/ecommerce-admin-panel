import { Eye, EyeOff } from 'lucide-react';
import { useId, useState, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';

import { cn } from '@/lib/cn';

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  label: string;
  error?: string;
  hint?: ReactNode;
  ref?: Ref<HTMLInputElement>;
  /** Rendered inside the input frame, at its right edge. */
  trailing?: ReactNode;
};

/* 16 px text: a smaller size makes iOS zoom the page when the field is focused (R-36). */
const inputClasses =
  'h-12 w-full rounded-sm border bg-white px-3 font-body text-base text-ink-900 placeholder:text-ink-600/70 disabled:bg-stone-100';

/** A labelled text input with its hint and error wired up for assistive technology. */
export function TextField({
  label,
  error,
  hint,
  className,
  trailing,
  required,
  ...input
}: FieldProps) {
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
      <div className="relative">
        <input
          id={id}
          required={required}
          aria-invalid={error !== undefined ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            inputClasses,
            error !== undefined ? 'border-danger-600' : 'border-line-400',
            trailing !== undefined && 'pr-12',
          )}
          {...input}
        />
        {trailing}
      </div>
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

/** A password input the visitor can reveal; the value is never echoed anywhere else. */
export function PasswordField(props: Omit<FieldProps, 'type' | 'trailing'>) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          onClick={() => setVisible((value) => !value)}
          className="absolute right-1 top-1 inline-flex h-10 w-10 items-center justify-center rounded-sm text-ink-600 hover:text-ink-900"
        >
          {visible ? (
            <EyeOff aria-hidden="true" className="h-5 w-5" />
          ) : (
            <Eye aria-hidden="true" className="h-5 w-5" />
          )}
        </button>
      }
    />
  );
}

type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type'> & {
  label: ReactNode;
  error?: string;
  ref?: Ref<HTMLInputElement>;
};

export function CheckboxField({ label, error, className, ...input }: CheckboxProps) {
  const id = useId();
  return (
    <div className={className}>
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="checkbox"
          aria-invalid={error !== undefined ? true : undefined}
          aria-describedby={error !== undefined ? `${id}-error` : undefined}
          className="mt-0.5 h-5 w-5 shrink-0 rounded-sm border-line-400 accent-wine-700"
          {...input}
        />
        <label htmlFor={id} className="text-sm text-ink-900">
          {label}
        </label>
      </div>
      {error !== undefined && (
        <p id={`${id}-error`} className="mt-1.5 text-[13px] text-danger-600">
          {error}
        </p>
      )}
    </div>
  );
}

type SelectProps = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'id'> & {
  label: string;
  error?: string;
  ref?: Ref<HTMLSelectElement>;
  children: ReactNode;
};

export function SelectField({
  label,
  error,
  className,
  children,
  required,
  ...select
}: SelectProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink-900">
        {label}
        {required !== true && <span className="ml-1 font-normal text-ink-600">(optional)</span>}
      </label>
      <select
        id={id}
        required={required}
        aria-invalid={error !== undefined ? true : undefined}
        aria-describedby={error !== undefined ? `${id}-error` : undefined}
        className={cn(inputClasses, error !== undefined ? 'border-danger-600' : 'border-line-400')}
        {...select}
      >
        {children}
      </select>
      {error !== undefined && (
        <p id={`${id}-error`} className="mt-1.5 text-[13px] text-danger-600">
          {error}
        </p>
      )}
    </div>
  );
}
