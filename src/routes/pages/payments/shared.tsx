import { useState, type FormEvent, type ReactNode } from 'react';

import { PageTabs } from '@/components/admin/Layout';
import { buttonClasses } from '@/components/ui/Button';
import { DATE_INPUT } from '@/features/payments';
import { cn } from '@/lib/cn';
import { usePermission } from '@/lib/permissions';

/** Refunds · Payments: one sidebar item, two tabs (ADMIN_SITEMAP.md A-07 / A-08, R-30). */
export function MoneyTabs() {
  const refunds = usePermission('refunds.view');
  const payments = usePermission('payments.view');
  return (
    <PageTabs
      tabs={[
        { to: '/refunds', label: 'Refunds', show: refunds },
        { to: '/payments', label: 'Payments', show: payments },
      ]}
    />
  );
}

export const inputClass =
  'h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

type Draft = { q: string; from: string; to: string };

/**
 * Search box and date range of a list. They apply on "Search"; the selects of the page apply at
 * once. Invalid dates never reach the address.
 */
export function ListFilters({
  idPrefix,
  label,
  placeholder,
  initial,
  filtered,
  onApply,
  onClear,
  children,
}: {
  idPrefix: string;
  label: string;
  placeholder: string;
  initial: Draft;
  filtered: boolean;
  onApply: (values: Draft) => void;
  onClear: () => void;
  children?: ReactNode;
}) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const values = { q: draft.q.trim(), from: draft.from.trim(), to: draft.to.trim() };
    for (const value of [values.from, values.to]) {
      if (value !== '' && !DATE_INPUT.test(value)) {
        setError('Enter dates as YYYY-MM-DD.');
        return;
      }
    }
    if (values.from !== '' && values.to !== '' && values.from > values.to) {
      setError('The end date is before the start date.');
      return;
    }
    setError(null);
    onApply(values);
  };

  const field = (key: keyof Draft, text: string, props: object = {}, width = '') => (
    <div className="flex flex-col gap-1 text-sm">
      <label htmlFor={`${idPrefix}-${key}`}>{text}</label>
      <input
        id={`${idPrefix}-${key}`}
        value={draft[key]}
        onChange={(event) => setDraft((d) => ({ ...d, [key]: event.target.value }))}
        aria-invalid={key === 'to' && error !== null ? true : undefined}
        aria-describedby={key === 'to' && error !== null ? `${idPrefix}-error` : undefined}
        {...props}
        className={cn(inputClass, width, key === 'to' && error !== null && 'border-danger-600')}
      />
    </div>
  );

  return (
    <form
      role="search"
      aria-label={label}
      onSubmit={submit}
      noValidate
      className="mb-4 flex flex-wrap items-start gap-3"
    >
      {field('q', 'Search', { type: 'search', maxLength: 100, placeholder }, 'w-72 max-w-full')}
      {children}
      {field('from', 'From', { type: 'date' })}
      {field('to', 'To', { type: 'date' })}
      <div className="flex gap-3 self-end">
        <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          Search
        </button>
        {filtered && (
          <button
            type="button"
            onClick={() => {
              setDraft({ q: '', from: '', to: '' });
              setError(null);
              onClear();
            }}
            className={buttonClasses({ variant: 'ghost', size: 'sm' })}
          >
            Clear filters
          </button>
        )}
      </div>
      {error !== null && (
        <p id={`${idPrefix}-error`} className="w-full text-[13px] text-danger-600">
          {error}
        </p>
      )}
    </form>
  );
}
