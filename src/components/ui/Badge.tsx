import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

const TONES = {
  new: 'bg-wine-700 text-white',
  best: 'border border-gold-500 bg-gold-100 text-wine-700',
  off: 'bg-blush-200 text-wine-900',
  low: 'bg-warning-50 text-warning-700',
  soldOut: 'bg-stone-100 text-ink-600',
  // Admin statuses
  ok: 'bg-success-50 text-success-800',
  warn: 'bg-warning-50 text-warning-700',
  danger: 'bg-danger-50 text-danger-600',
  muted: 'bg-stone-100 text-ink-600',
  info: 'bg-wine-50 text-wine-800',
} as const;

export type BadgeTone = keyof typeof TONES;

type Props = { tone: keyof typeof TONES; children: ReactNode; className?: string };

export function Badge({ tone, children, className }: Props) {
  return (
    <span
      className={cn(
        'inline-flex h-[22px] items-center rounded-sm px-2 text-[11px] font-medium uppercase tracking-[0.08em]',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
