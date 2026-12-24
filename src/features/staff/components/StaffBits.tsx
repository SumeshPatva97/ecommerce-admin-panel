import { Badge, type BadgeTone } from '@/components/ui/Badge';

import { STATUS_LABELS, type StaffStatus } from '../types';

const STATUS_TONES: Record<StaffStatus, BadgeTone> = {
  PENDING_VERIFICATION: 'info',
  ACTIVE: 'ok',
  SUSPENDED: 'warn',
  DISABLED: 'muted',
};

export function StatusBadge({ status }: { status: StaffStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>;
}

/** Admin screens other than the dashboard and orders are built for larger screens (D-27). */
export function LargerScreenNotice() {
  return (
    <p className="mb-4 border border-line-200 bg-white p-3 text-sm text-ink-600 lg:hidden">
      This screen works best on a larger screen.
    </p>
  );
}
