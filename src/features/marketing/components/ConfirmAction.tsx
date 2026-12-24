import { useState, type ReactNode } from 'react';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { useReauth } from '@/features/auth';

/**
 * A header action that asks first: the button opens a confirm dialog, the change runs through
 * `withReauth`, and a failure (409 included) shows in the dialog. The dialog's confirm button is
 * disabled while the change runs, so it cannot be sent twice.
 */
export function ConfirmAction({
  label,
  title,
  consequences,
  confirmLabel = label,
  variant = 'secondary',
  onConfirm,
}: {
  label: string;
  title: string;
  consequences: ReactNode[];
  confirmLabel?: string;
  variant?: 'primary' | 'secondary' | 'danger';
  onConfirm: () => Promise<void>;
}) {
  const withReauth = useReauth();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size="sm" onClick={() => setOpen(true)}>
        {label}
      </Button>
      {open && (
        <ConfirmDialog
          title={title}
          consequences={consequences}
          confirmLabel={confirmLabel}
          danger={variant === 'danger'}
          onClose={() => setOpen(false)}
          onConfirm={() => withReauth(onConfirm)}
        />
      )}
    </>
  );
}
