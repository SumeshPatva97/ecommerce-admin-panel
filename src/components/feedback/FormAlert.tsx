import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';
import type { FormProblem } from '@/lib/forms';

type Props = {
  problem?: FormProblem | null;
  tone?: 'error' | 'success' | 'info';
  children?: ReactNode;
  className?: string;
};

const tones = {
  error: 'border-danger-600 bg-danger-50 text-danger-600',
  success: 'border-success-600 bg-success-50 text-success-800',
  info: 'border-line-400 bg-white text-ink-900',
};

/** The message above a form: a failure that belongs to no single field, or a confirmation. */
export function FormAlert({ problem, tone = 'error', children, className }: Props) {
  if ((problem === null || problem === undefined) && children === undefined) return null;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('rounded-sm border px-4 py-3 text-sm', tones[tone], className)}
    >
      {problem?.message}
      {children}
      {problem?.requestId != null && (
        <span className="mt-1 block text-xs opacity-80">Reference: {problem.requestId}</span>
      )}
    </div>
  );
}
