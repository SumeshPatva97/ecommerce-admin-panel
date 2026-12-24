import type { ReactNode } from 'react';
import { NavLink } from 'react-router';

import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/cn';

import { thresholdText } from '../format';
import type { StockBlock } from '../types';

/** Out of stock, Low or In stock, from the API's own `isLowStock` and `available`. */
export function StockBadge({ stock }: { stock: Pick<StockBlock, 'available' | 'isLowStock'> }) {
  if (stock.available <= 0) return <Badge tone="danger">Out of stock</Badge>;
  if (stock.isLowStock) return <Badge tone="warn">Low</Badge>;
  return <Badge tone="ok">In stock</Badge>;
}

/**
 * Tabs that are pages. Unlike the shared `PageTabs`, each link matches its path exactly, so
 * "All" is not marked on `/inventory/low-stock`.
 */
export function ExactTabs({
  label,
  tabs,
}: {
  label: string;
  tabs: { to: string; label: string; show: boolean }[];
}) {
  const visible = tabs.filter((tab) => tab.show);
  if (visible.length < 2) return null;
  return (
    <nav aria-label={label} className="mb-6 flex gap-1 border-b border-line-200">
      {visible.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end
          className={({ isActive }) =>
            cn(
              '-mb-px inline-flex min-h-11 items-center border-b-2 px-4 text-sm no-underline',
              isActive
                ? 'border-wine-700 font-semibold text-wine-800'
                : 'border-transparent text-ink-600 hover:text-ink-900',
            )
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}

/** All stock · Low stock (ADMIN_SITEMAP.md A-18). */
export function InventoryTabs() {
  return (
    <ExactTabs
      label="Inventory views"
      tabs={[
        { to: '/inventory', label: 'All stock', show: true },
        { to: '/inventory/low-stock', label: 'Low stock', show: true },
      ]}
    />
  );
}

export const filterInputClass =
  'h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

/** A labelled filter control laid out like the other list filters. */
export function FilterLabel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      {children}
    </label>
  );
}

/** The four numbers of a variant as a small definition list. */
export function StockFigures({ stock }: { stock: StockBlock }) {
  const items: [string, ReactNode][] = [
    ['On hand', stock.onHand],
    ['Reserved', stock.reserved],
    ['Available', stock.available],
    ['Low-stock level', thresholdText(stock)],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
      {items.map(([term, value]) => (
        <div key={term}>
          <dt className="text-ink-600">{term}</dt>
          <dd className="text-lg font-semibold text-ink-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
