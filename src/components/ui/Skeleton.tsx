import { cn } from '@/lib/cn';

/** A quiet block that holds the place of content while it loads (no spinner for content areas). */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('animate-pulse rounded-sm bg-blush-100', className)} />
  );
}
