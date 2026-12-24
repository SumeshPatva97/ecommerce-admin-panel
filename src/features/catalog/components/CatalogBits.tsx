import { useId, useState, type FormEvent, type ReactNode } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';

import { Card, PageTabs } from '@/components/admin/Layout';
import { Badge } from '@/components/ui/Badge';
import { buttonClasses } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { usePermission } from '@/lib/permissions';

import { STATUS_FILTERS, type MasterStatus, type StatusFilter } from '../types';

/** Active / Inactive, or Deleted for a soft-deleted record. */
export function MasterStatusBadge({
  status,
  deletedAt = null,
}: {
  status: MasterStatus;
  deletedAt?: string | null;
}) {
  if (deletedAt !== null) return <Badge tone="danger">Deleted</Badge>;
  return status === 'ACTIVE' ? (
    <Badge tone="ok">Active</Badge>
  ) : (
    <Badge tone="muted">Inactive</Badge>
  );
}

/** Tabs of Categories & brands (ADMIN_SITEMAP.md A-14 … A-16, R-30). */
export function CatalogTabs() {
  const canCategories = usePermission('categories.view');
  const canBrands = usePermission('brands.view');
  const canCollections = usePermission('collections.view');
  return (
    <PageTabs
      tabs={[
        { to: '/categories', label: 'Categories', show: canCategories },
        { to: '/brands', label: 'Brands', show: canBrands },
        { to: '/collections', label: 'Collections', show: canCollections },
      ]}
    />
  );
}

const textareaClasses =
  'w-full rounded-sm border bg-white p-3 font-body text-base text-ink-900 disabled:bg-stone-100';

/** A labelled multi-line input, wired like `TextField`. */
export function TextAreaField({
  label,
  error,
  hint,
  className,
  rows = 4,
  ...input
}: UseFormRegisterReturn & {
  label: string;
  error?: string;
  hint?: ReactNode;
  className?: string;
  rows?: number;
}) {
  const id = useId();
  const describedBy =
    [hint !== undefined ? `${id}-hint` : null, error !== undefined ? `${id}-error` : null]
      .filter((value) => value !== null)
      .join(' ') || undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink-900">
        {label}
        <span className="ml-1 font-normal text-ink-600">(optional)</span>
      </label>
      <textarea
        id={id}
        rows={rows}
        aria-invalid={error !== undefined ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          textareaClasses,
          error !== undefined ? 'border-danger-600' : 'border-line-400',
        )}
        {...input}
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

/** Search engine title and description (catalog-common `seoSchema`: 160 / 320). */
export function SeoCard({
  title,
  description,
  errors,
}: {
  title: UseFormRegisterReturn;
  description: UseFormRegisterReturn;
  errors?: { title?: { message?: string }; description?: { message?: string } };
}) {
  return (
    <Card title="Search engines">
      <div className="space-y-4">
        <TextField
          label="SEO title"
          maxLength={160}
          hint="Up to 160 characters. Empty uses the name."
          error={errors?.title?.message}
          {...title}
        />
        <TextAreaField
          label="SEO description"
          rows={3}
          hint="Up to 320 characters."
          error={errors?.description?.message}
          {...description}
        />
      </div>
    </Card>
  );
}

const inputClass =
  'h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

/** Search box and status filter of a master list; more filters can be passed as children. */
export function MasterFilters({
  label,
  q,
  status,
  placeholder,
  onChange,
  children,
}: {
  label: string;
  q: string;
  status: StatusFilter | undefined;
  placeholder: string;
  onChange: (changes: Record<string, string>) => void;
  children?: ReactNode;
}) {
  const [search, setSearch] = useState(q);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onChange({ q: search.trim() });
  };
  return (
    <form
      role="search"
      aria-label={label}
      onSubmit={submit}
      className="mb-4 flex flex-wrap items-end gap-3"
    >
      <label className="flex flex-col gap-1 text-sm">
        Search
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={placeholder}
          className={inputClass}
        />
      </label>
      <FilterSelect
        label="Status"
        value={status ?? ''}
        onChange={(value) => onChange({ status: value })}
        options={[{ value: '', label: 'All' }, ...STATUS_FILTERS]}
      />
      {children}
      <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
        Search
      </button>
    </form>
  );
}

export function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A small square image, or a blank square when there is none. */
export function Thumb({ url, alt = '' }: { url: string | null | undefined; alt?: string }) {
  return url ? (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      className="h-10 w-10 shrink-0 rounded-sm border border-line-200 object-cover"
    />
  ) : (
    <span
      aria-hidden="true"
      className="inline-block h-10 w-10 shrink-0 rounded-sm border border-line-200 bg-stone-100"
    />
  );
}
