import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';

import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { usePermission } from '@/lib/permissions';

import { searchTargets } from '../api';
import { taxKeys } from '../keys';
import { TARGET_LABELS, TARGET_PLURALS, type TargetType } from '../types';

const inputClass =
  'h-11 w-full rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

/**
 * Chooses the product or category of a tax assignment. It searches their own admin lists, which
 * need `products.view` / `categories.view`; without that the id can still be pasted.
 */
export function TargetPicker({
  type,
  field,
  error,
}: {
  type: TargetType;
  field: UseFormRegisterReturn;
  error?: string;
}) {
  const searchId = useId();
  const canBrowse = usePermission(type === 'PRODUCT' ? 'products.view' : 'categories.view');
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const label = TARGET_LABELS[type];
  const results = useQuery({
    queryKey: taxKeys.targets(type, q),
    queryFn: ({ signal }) => searchTargets(type, q, signal),
    enabled: canBrowse,
  });

  if (!canBrowse) {
    return (
      <TextField
        label={`${label} ID`}
        required
        hint={`You cannot browse ${TARGET_PLURALS[type].toLowerCase()} here; paste the ID.`}
        error={error}
        {...field}
      />
    );
  }

  return (
    <div className="space-y-2">
      <div>
        <label htmlFor={searchId} className="mb-1.5 block text-sm font-medium text-ink-900">
          Find a {label.toLowerCase()}
        </label>
        <div className="flex gap-2">
          <input
            id={searchId}
            type="search"
            value={draft}
            className={inputClass}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                setQ(draft.trim());
              }
            }}
          />
          <Button variant="secondary" size="sm" onClick={() => setQ(draft.trim())}>
            Find
          </Button>
        </div>
      </div>
      <SelectField label={label} required error={error} {...field}>
        <option value="">
          {results.isPending
            ? 'Loading…'
            : results.isError
              ? 'Could not load the list'
              : results.data.length === 0
                ? 'Nothing found'
                : `Choose a ${label.toLowerCase()}`}
        </option>
        {(results.data ?? []).map((row) => (
          <option key={row.id} value={row.id}>
            {row.name}
          </option>
        ))}
      </SelectField>
    </div>
  );
}
