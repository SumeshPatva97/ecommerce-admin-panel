import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { Card } from '@/components/admin/Layout';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { formatDateTime } from '@/lib/dates';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

import { addOrderNote } from '../api';
import { useOrderCache } from '../hooks';
import { ACTOR_LABELS } from '../labels';
import { noteSchema, type NoteValues } from '../schemas';
import type { AdminOrder } from '../types';
import { TextAreaField } from './OrderBits';

/** Internal notes (staff only, never shown to the customer); adding one needs `orders.update`. */
export function NotesCard({ order }: { order: AdminOrder }) {
  const canUpdate = usePermission('orders.update');
  const withReauth = useReauth();
  const cache = useOrderCache();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<NoteValues>({ resolver: zodResolver(noteSchema), defaultValues: { note: '' } });
  const notes = [...order.notes].reverse();

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setSaved(false);
    try {
      await withReauth(() => addOrderNote(order.id, values.note.trim()));
      reset({ note: '' });
      setSaved(true);
      await cache.refresh(order.id);
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, ['note']));
    }
  });

  return (
    <Card title="Internal notes">
      {notes.length === 0 ? (
        <p className="text-sm text-ink-600">No notes yet.</p>
      ) : (
        <ul className="space-y-3 text-sm">
          {notes.map((note) => (
            <li key={note.id} className="border-l-2 border-line-200 pl-3">
              <p className="whitespace-pre-line break-words">{note.note}</p>
              <div className="text-ink-600">
                {formatDateTime(note.at)} · {ACTOR_LABELS[note.actor.type]}
              </div>
            </li>
          ))}
        </ul>
      )}
      {canUpdate && (
        <form onSubmit={(event) => void submit(event)} noValidate className="mt-5 space-y-3">
          <FormAlert problem={problem} />
          {saved && <FormAlert tone="success">Note added.</FormAlert>}
          <TextAreaField
            label="New note"
            required
            maxLength={1000}
            hint="Only staff can see it."
            error={errors.note?.message}
            {...register('note', { onChange: () => setSaved(false) })}
          />
          <Button type="submit" size="sm" variant="secondary" disabled={isSubmitting}>
            {isSubmitting ? 'Adding…' : 'Add note'}
          </Button>
        </form>
      )}
    </Card>
  );
}
