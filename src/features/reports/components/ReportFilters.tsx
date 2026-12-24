import { useId, useState, type FormEvent, type ReactNode } from 'react';

import { Button, buttonClasses } from '@/components/ui/Button';
import { useBrandOptions, useCategoryOptions } from '@/features/products';

import { allLabel, FILTERS, optionsOf, type FilterKey, type ReportDef } from '../catalogue';
import { checkValues, type FilterValues } from '../query';

export const inputClass =
  'h-11 w-full rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

type Control = { id: string; describedBy?: string };

function Labelled({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (control: Control) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label htmlFor={id}>{label}</label>
      {children({ id, describedBy: hint === undefined ? undefined : hintId })}
      {hint !== undefined && (
        <span id={hintId} className="text-xs text-ink-600">
          {hint}
        </span>
      )}
    </div>
  );
}

function LookupSelect({
  kind,
  value,
  onChange,
}: {
  kind: 'categoryId' | 'brandId';
  value: string;
  onChange: (value: string) => void;
}) {
  const categories = useCategoryOptions();
  const brands = useBrandOptions();
  const source = kind === 'categoryId' ? categories : brands;
  if (!source.allowed) return null;
  const options =
    kind === 'categoryId'
      ? (categories.data ?? []).map((c) => ({ value: c.id, label: c.label }))
      : (brands.data ?? []).map((b) => ({ value: b.id, label: b.name }));
  return (
    <Labelled label={FILTERS[kind].label}>
      {({ id }) => (
        <select
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={inputClass}
        >
          <option value="">All</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Labelled>
  );
}

/**
 * The report's filters. Nothing is asked of the API until "Run report"; the values then go into
 * the address, so a filtered report can be bookmarked or shared with a colleague who has access.
 */
export function ReportFilters({
  def,
  values,
  onApply,
  onReset,
}: {
  def: ReportDef;
  values: FilterValues;
  onApply: (values: FilterValues) => void;
  onReset: () => void;
}) {
  const [draft, setDraft] = useState<FilterValues>(values);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (key: string, value: string) => setDraft((d) => ({ ...d, [key]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const message = checkValues(def, draft);
    setProblem(message);
    if (message === null) onApply(draft);
  };

  const field = (key: FilterKey) => {
    const spec = FILTERS[key];
    const value = draft[key] ?? '';
    switch (spec.kind) {
      case 'select':
        return (
          <Labelled key={key} label={spec.label}>
            {({ id }) => (
              <select
                id={id}
                value={value}
                onChange={(event) => set(key, event.target.value)}
                className={inputClass}
              >
                <option value="">{allLabel(def, key)}</option>
                {optionsOf(def, key).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}
          </Labelled>
        );
      case 'text':
        return (
          <Labelled key={key} label={spec.label} hint={spec.hint}>
            {({ id, describedBy }) => (
              <input
                id={id}
                value={value}
                maxLength={spec.maxLength}
                aria-describedby={describedBy}
                onChange={(event) => set(key, event.target.value)}
                className={inputClass}
              />
            )}
          </Labelled>
        );
      case 'checkbox': {
        const checked = value === '' ? spec.defaultValue : value === 'true';
        return (
          <label key={key} className="flex min-h-11 items-center gap-3 self-end text-sm">
            <input
              type="checkbox"
              checked={checked}
              onChange={(event) => set(key, String(event.target.checked))}
              className="h-5 w-5 rounded-sm border-line-400 accent-wine-700"
            />
            {spec.label}
          </label>
        );
      }
      case 'lookup':
        return (
          <LookupSelect
            key={key}
            kind={key === 'brandId' ? 'brandId' : 'categoryId'}
            value={value}
            onChange={(next) => set(key, next)}
          />
        );
    }
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label={`Filter ${def.title}`}
      className="mb-6 grid gap-3 border border-line-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 print:hidden"
    >
      {def.monthly === true && (
        <Labelled label="Return month" hint="A month replaces the dates.">
          {({ id, describedBy }) => (
            <input
              id={id}
              type="month"
              value={draft.period ?? ''}
              aria-describedby={describedBy}
              onChange={(event) => set('period', event.target.value)}
              className={inputClass}
            />
          )}
        </Labelled>
      )}
      {def.dates !== 'none' && (
        <>
          <Labelled
            label="From"
            hint={def.dates === 'optional' ? 'Leave both empty for the last 90 days.' : undefined}
          >
            {({ id, describedBy }) => (
              <input
                id={id}
                type="date"
                value={draft.from ?? ''}
                aria-describedby={describedBy}
                onChange={(event) => set('from', event.target.value)}
                className={inputClass}
              />
            )}
          </Labelled>
          <Labelled label="To">
            {({ id }) => (
              <input
                id={id}
                type="date"
                value={draft.to ?? ''}
                onChange={(event) => set('to', event.target.value)}
                className={inputClass}
              />
            )}
          </Labelled>
        </>
      )}
      {def.filters.map(field)}
      {problem !== null && (
        <p role="alert" className="text-sm text-danger-600 sm:col-span-2 lg:col-span-4">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-3 sm:col-span-2 lg:col-span-4">
        <button type="submit" className={buttonClasses({ size: 'sm' })}>
          Run report
        </button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setProblem(null);
            onReset();
          }}
        >
          Reset filters
        </Button>
      </div>
    </form>
  );
}
