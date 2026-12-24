import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { isNotFound } from '@/lib/apiClient';
import { toProblem } from '@/lib/forms';

import { lookupCode } from '../api';
import { inventoryKeys } from '../keys';
import { CODE, normalizeCode } from '../schemas';
import type { LookupResult } from '../types';

type Props = {
  /** Names the form for assistive technology, e.g. "Find a variant". */
  formLabel: string;
  label?: string;
  hint?: string;
  /** A scan screen starts in its scan field. */
  focusOnMount?: boolean;
  onFound: (variant: LookupResult) => void;
};

/**
 * A scanner lookup (FR-INV-002): a barcode scanner types the code and presses Enter, which is
 * also how a person uses it. After a match the field is emptied and keeps the focus, ready for
 * the next scan. Uses `GET /admin/inventory/lookup` (`inventory.view`).
 */
export function ScanField({
  formLabel,
  label = 'Scan or enter SKU',
  hint = 'Scan a barcode or type a SKU, then press Enter.',
  focusOnMount = false,
  onFound,
}: Props) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (focusOnMount) inputRef.current?.focus();
  }, [focusOnMount]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const code = normalizeCode(value);
    if (code === '') {
      setError('Enter a SKU or barcode.');
      return;
    }
    if (!CODE.test(code)) {
      setError('A SKU or barcode has only letters, digits, - and _.');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const found = await queryClient.fetchQuery({
        queryKey: inventoryKeys.lookup(code),
        queryFn: ({ signal }) => lookupCode(code, signal),
        staleTime: 0,
      });
      setValue('');
      onFound(found);
    } catch (problem) {
      setError(
        isNotFound(problem)
          ? `No variant has the SKU or barcode ${code}.`
          : toProblem(problem).message,
      );
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  return (
    <form
      aria-label={formLabel}
      onSubmit={(event) => void submit(event)}
      noValidate
      className="flex flex-wrap items-start gap-3"
    >
      <TextField
        ref={inputRef}
        label={label}
        required
        hint={hint}
        error={error}
        value={value}
        maxLength={64}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        enterKeyHint="search"
        onChange={(event) => {
          setValue(event.target.value);
          if (error !== undefined) setError(undefined);
        }}
        className="w-full max-w-sm"
      />
      <Button type="submit" variant="secondary" size="sm" className="mt-7" disabled={busy}>
        {busy ? 'Finding…' : 'Find'}
      </Button>
    </form>
  );
}
