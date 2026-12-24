import { useState, type ReactNode } from 'react';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { toProblem, type FormProblem } from '@/lib/forms';

/**
 * Delete (soft delete, confirmed) or Restore for a catalog master. Both need the module's
 * `.delete` permission. The API refuses a delete while the record is in use and says why; the
 * message shows in the dialog.
 */
export function RecordActions({
  noun,
  name,
  deleted,
  allowed,
  consequences,
  onDelete,
  onRestore,
  onRestoreFailed,
}: {
  noun: string;
  name: string;
  deleted: boolean;
  allowed: boolean;
  consequences: ReactNode[];
  onDelete: () => Promise<void>;
  onRestore: () => Promise<void>;
  onRestoreFailed: (problem: FormProblem) => void;
}) {
  const withReauth = useReauth();
  const [confirming, setConfirming] = useState(false);
  const [restoring, setRestoring] = useState(false);
  if (!allowed) return null;

  if (deleted) {
    const restore = async () => {
      setRestoring(true);
      try {
        await withReauth(onRestore);
      } catch (error) {
        if (!(error instanceof ReauthCancelled)) onRestoreFailed(toProblem(error));
      } finally {
        setRestoring(false);
      }
    };
    return (
      <Button size="sm" onClick={() => void restore()} disabled={restoring}>
        {restoring ? 'Restoring…' : `Restore ${noun}`}
      </Button>
    );
  }
  return (
    <>
      <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
        Delete {noun}
      </Button>
      {confirming && (
        <ConfirmDialog
          title={`Delete ${name}?`}
          consequences={[
            ...consequences,
            'It can be restored later. The change is kept in the audit log.',
          ]}
          confirmLabel={`Delete ${noun}`}
          danger
          onClose={() => setConfirming(false)}
          onConfirm={() => withReauth(onDelete)}
        />
      )}
    </>
  );
}
