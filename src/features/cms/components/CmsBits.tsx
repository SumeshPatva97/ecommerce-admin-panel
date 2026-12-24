import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';

import { PageTabs } from '@/components/admin/Layout';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonClasses } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { FilterSelect, listCategories } from '@/features/catalog';
import { usePermission } from '@/lib/permissions';

import { cmsKeys } from '../keys';
import type { ActiveStatus, BannerState, PageStatus } from '../types';

/** Tabs of Banners & CMS (ADMIN_SITEMAP.md A-26 … A-28). */
export function CmsTabs() {
  const canBanners = usePermission('banners.view');
  const canCms = usePermission('cms.view');
  return (
    <PageTabs
      tabs={[
        { to: '/banners', label: 'Banners', show: canBanners },
        { to: '/cms/blocks', label: 'Homepage blocks', show: canCms },
        { to: '/cms/pages', label: 'Pages', show: canCms },
      ]}
    />
  );
}

export function BannerStateBadge({ state }: { state: BannerState }) {
  switch (state) {
    case 'LIVE':
      return <Badge tone="ok">Live</Badge>;
    case 'SCHEDULED':
      return <Badge tone="info">Scheduled</Badge>;
    case 'EXPIRED':
      return <Badge tone="warn">Expired</Badge>;
    case 'INACTIVE':
      return <Badge tone="muted">Inactive</Badge>;
  }
}

export function PageStatusBadge({ status }: { status: PageStatus }) {
  return status === 'PUBLISHED' ? (
    <Badge tone="ok">Published</Badge>
  ) : (
    <Badge tone="muted">Draft</Badge>
  );
}

export function ActiveBadge({ status }: { status: ActiveStatus }) {
  return status === 'ACTIVE' ? (
    <Badge tone="ok">Active</Badge>
  ) : (
    <Badge tone="muted">Inactive</Badge>
  );
}

/** Filters of a CMS list, kept in the address. A search box is shown when `search` is given. */
export function ListFilters({
  label,
  selects,
  search,
  onChange,
}: {
  label: string;
  selects: {
    name: string;
    label: string;
    value: string;
    options: { value: string; label: string }[];
  }[];
  /** A text filter: `name` is its address parameter (default q), `label` its label. */
  search?: { value: string; placeholder: string; name?: string; label?: string };
  onChange: (changes: Record<string, string>) => void;
}) {
  const [q, setQ] = useState(search?.value ?? '');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onChange({ [search?.name ?? 'q']: q.trim() });
  };
  return (
    <form
      role="search"
      aria-label={label}
      onSubmit={submit}
      className="mb-4 flex flex-wrap items-end gap-3"
    >
      {search !== undefined && (
        <label className="flex flex-col gap-1 text-sm">
          {search.label ?? 'Search'}
          <input
            type="search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder={search.placeholder}
            className="h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700"
          />
        </label>
      )}
      {selects.map((select) => (
        <FilterSelect
          key={select.name}
          label={select.label}
          value={select.value}
          onChange={(value) => onChange({ [select.name]: value })}
          options={[{ value: '', label: 'All' }, ...select.options]}
        />
      ))}
      {search !== undefined && (
        <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          {search.label === undefined ? 'Search' : 'Apply'}
        </button>
      )}
    </form>
  );
}

/** Up / Down buttons of a list row (no drag and drop). */
export function MoveButtons({
  name,
  first,
  last,
  busy,
  onMove,
}: {
  name: string;
  first: boolean;
  last: boolean;
  busy: boolean;
  onMove: (by: -1 | 1) => void;
}) {
  return (
    <span className="flex flex-wrap gap-1">
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Move ${name} up`}
        disabled={busy || first}
        onClick={() => onMove(-1)}
      >
        Up
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Move ${name} down`}
        disabled={busy || last}
        onClick={() => onMove(1)}
      >
        Down
      </Button>
    </span>
  );
}

/**
 * An optional category (banners on category pages, size-guide blocks). With categories.view it
 * is a list of active categories; without it, the id can be typed.
 */
export function CategoryField({
  field,
  current,
  error,
  hint,
}: {
  field: UseFormRegisterReturn;
  current: string;
  error?: string;
  hint?: ReactNode;
}) {
  const canView = usePermission('categories.view');
  const options = useQuery({
    queryKey: cmsKeys.categoryOptions(),
    queryFn: ({ signal }) => listCategories({ limit: 100, status: 'ACTIVE' }, signal),
    enabled: canView,
    staleTime: 60_000,
  });
  if (!canView || options.isError) {
    return (
      <TextField
        label="Category id"
        hint={hint ?? 'You cannot list categories; paste the category id if needed.'}
        error={error}
        {...field}
      />
    );
  }
  if (options.isPending) {
    // The registered select mounts once its options exist, so the saved value can be selected.
    return (
      <SelectField label="Category" disabled defaultValue="">
        <option value="">Loading categories…</option>
      </SelectField>
    );
  }
  const items = options.data.items;
  const known = current === '' || items.some((c) => c.id === current);
  return (
    <div>
      <SelectField label="Category" error={error} {...field}>
        <option value="">No category</option>
        {!known && <option value={current}>Another category ({current.slice(0, 8)}…)</option>}
        {items.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </SelectField>
      {hint !== undefined && <p className="mt-1.5 text-[13px] text-ink-600">{hint}</p>}
    </div>
  );
}
