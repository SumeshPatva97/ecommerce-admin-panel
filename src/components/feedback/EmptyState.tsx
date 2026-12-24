import type { ReactNode } from 'react';

type Props = { title: string; children?: ReactNode; action?: ReactNode };

export function EmptyState({ title, children, action }: Props) {
  return (
    <div className="mx-auto max-w-md px-4 py-12 text-center">
      <h2 className="text-2xl">{title}</h2>
      {children && <div className="mt-2 text-sm text-ink-600">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
