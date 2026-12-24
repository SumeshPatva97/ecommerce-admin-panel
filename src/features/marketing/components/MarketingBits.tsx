import { useState, type FormEvent, type ReactNode } from 'react';

import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { buttonClasses } from '@/components/ui/Button';

import type { CouponStatus, CouponUsageStatus, CouponValidity, PromotionStatus } from '../types';

const VALIDITY: Record<CouponValidity, { tone: BadgeTone; label: string }> = {
  ACTIVE: { tone: 'ok', label: 'Running' },
  SCHEDULED: { tone: 'info', label: 'Scheduled' },
  EXPIRED: { tone: 'muted', label: 'Expired' },
  INACTIVE: { tone: 'muted', label: 'Inactive' },
};

/** Whether the coupon can be used now (the API works it out from status and dates). */
export function CouponValidityBadge({ validity }: { validity: CouponValidity }) {
  const { tone, label } = VALIDITY[validity];
  return <Badge tone={tone}>{label}</Badge>;
}

export function CouponStatusBadge({ status }: { status: CouponStatus }) {
  return status === 'ACTIVE' ? (
    <Badge tone="ok">Active</Badge>
  ) : (
    <Badge tone="muted">Inactive</Badge>
  );
}

const PROMOTION: Record<PromotionStatus, { tone: BadgeTone; label: string }> = {
  DRAFT: { tone: 'muted', label: 'Draft' },
  SCHEDULED: { tone: 'info', label: 'Scheduled' },
  ACTIVE: { tone: 'ok', label: 'Active' },
  PAUSED: { tone: 'warn', label: 'Paused' },
  EXPIRED: { tone: 'muted', label: 'Expired' },
};

export function PromotionStatusBadge({ status }: { status: PromotionStatus }) {
  const { tone, label } = PROMOTION[status];
  return <Badge tone={tone}>{label}</Badge>;
}

const USAGE: Record<CouponUsageStatus, { tone: BadgeTone; label: string }> = {
  RESERVED: { tone: 'warn', label: 'Reserved' },
  REDEEMED: { tone: 'ok', label: 'Redeemed' },
  RELEASED: { tone: 'muted', label: 'Released' },
};

export function UsageStatusBadge({ status }: { status: CouponUsageStatus }) {
  const { tone, label } = USAGE[status];
  return <Badge tone={tone}>{label}</Badge>;
}

/** ADMIN_SITEMAP "Notice" on phones: the screen works, but a larger one is easier. */
export function MarketingScreenNotice() {
  return (
    <p className="mb-4 border border-line-200 bg-white p-3 text-sm text-ink-600 lg:hidden">
      This screen works best on a larger screen.
    </p>
  );
}

const inputClass =
  'h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

/** Search box of a list; more filters come as children. The search runs on submit. */
export function ListFilters({
  label,
  q,
  placeholder,
  onSearch,
  children,
}: {
  label: string;
  q: string;
  placeholder: string;
  onSearch: (q: string) => void;
  children?: ReactNode;
}) {
  const [search, setSearch] = useState(q);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSearch(search.trim());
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
          maxLength={100}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={placeholder}
          className={inputClass}
        />
      </label>
      {children}
      <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
        Search
      </button>
    </form>
  );
}

/** A labelled date filter (YYYY-MM-DD, India time) that applies on change. */
export function DateFilter({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <input
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      />
    </label>
  );
}
