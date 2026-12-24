import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { CheckboxField, TextField } from '@/components/ui/Field';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { applyApiError, type FormProblem } from '@/lib/forms';

import { updateThreshold } from '../api';
import { thresholdSchema, type ThresholdValues } from '../schemas';
import type { StockBlock, ThresholdResult } from '../types';

type Props = {
  variantId: string;
  sku: string;
  stock: Pick<StockBlock, 'lowStockThreshold' | 'effectiveThreshold'>;
  onSaved: (result: ThresholdResult) => void;
  onClose: () => void;
};

/**
 * The low-stock level of one variant (`PATCH /admin/inventory/:variantId`, `inventory.update`).
 * Empty override = the global default (Settings › Inventory, OQ-47).
 */
export function ThresholdDialog({ variantId, sku, stock, onSaved, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const withReauth = useReauth();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    control,
    formState: { errors, isSubmitting },
  } = useForm<ThresholdValues>({
    resolver: zodResolver(thresholdSchema),
    defaultValues: {
      useDefault: stock.lowStockThreshold === null,
      value: String(stock.lowStockThreshold ?? stock.effectiveThreshold),
    },
  });
  const useDefault = useWatch({ control, name: 'useDefault' });

  useEffect(() => {
    const dialog = ref.current;
    if (dialog !== null && !dialog.open) dialog.showModal();
    setFocus(stock.lowStockThreshold === null ? 'useDefault' : 'value');
  }, [setFocus, stock.lowStockThreshold]);

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const next = values.useDefault ? null : Number(values.value);
    try {
      const result = await withReauth(() => updateThreshold(variantId, next));
      onSaved(result);
      onClose();
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, ['value'], { lowStockThreshold: 'value' }));
    }
  });

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!isSubmitting) onClose();
      }}
      className="w-full max-w-md rounded-sm border border-line-200 bg-white p-6 shadow-2 backdrop:bg-ink-900/40"
    >
      <h2 id={titleId} className="text-2xl">
        Low-stock level for {sku}
      </h2>
      <p className="mt-2 text-sm text-ink-600">
        The variant counts as low when its available stock is at or below this number.
      </p>
      <form onSubmit={submit} noValidate className="mt-5 space-y-4">
        <FormAlert problem={problem} />
        <CheckboxField
          label={
            stock.lowStockThreshold === null
              ? `Use the store default (now ${stock.effectiveThreshold})`
              : 'Use the store default'
          }
          {...register('useDefault')}
        />
        <TextField
          label="Low-stock level"
          inputMode="numeric"
          required
          disabled={useDefault}
          hint="A whole number from 0 to 10000."
          error={errors.value?.message}
          className="max-w-xs"
          {...register('value')}
        />
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : 'Save level'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
