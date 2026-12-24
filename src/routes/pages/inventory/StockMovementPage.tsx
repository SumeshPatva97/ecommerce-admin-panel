import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import {
  useFieldArray,
  useForm,
  useWatch,
  type FieldErrors,
  type Path,
  type UseFormRegister,
} from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';

import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { ReauthCancelled, useReauth } from '@/features/auth';
import {
  historyPath,
  inventoryKeys,
  isDecrease,
  lookupCode,
  MAX_MOVEMENT_ITEMS,
  movementBody,
  movementSchema,
  normalizeCode,
  parsePastedLines,
  REASON_CODES,
  REASON_LABELS,
  recordMovement,
  ScanField,
  SKU,
  variantLabel,
  type LookupResult,
  type MovementResult,
  type MovementType,
  type MovementValues,
} from '@/features/inventory';
import { LargerScreenNotice } from '@/features/staff';
import { isNotFound } from '@/lib/apiClient';
import { cn } from '@/lib/cn';
import { applyApiError, type FormProblem } from '@/lib/forms';

const TYPE_LABELS: Record<MovementType, string> = {
  STOCK_IN: 'Stock in (adds stock)',
  STOCK_OUT: 'Stock out (removes stock)',
  ADJUSTMENT_INCREASE: 'Adjustment up (correction)',
  ADJUSTMENT_DECREASE: 'Adjustment down (correction)',
};

/** Reasons that fit each type; the API accepts any pairing, this only orders the list. */
const SUGGESTED: Record<MovementType, string[]> = {
  STOCK_IN: ['PURCHASE', 'INITIAL_STOCK', 'FOUND', 'OTHER'],
  STOCK_OUT: ['RETURN_TO_VENDOR', 'DAMAGED', 'LOST', 'OTHER'],
  ADJUSTMENT_INCREASE: ['CYCLE_COUNT', 'FOUND', 'OTHER'],
  ADJUSTMENT_DECREASE: ['CYCLE_COUNT', 'DAMAGED', 'LOST', 'OTHER'],
};

const EMPTY: MovementValues = {
  type: 'STOCK_IN',
  reasonCode: '',
  reference: '',
  note: '',
  items: [],
};

/** SKUs handed over in the address (`?sku=A,B` from the stock list), valid ones only. */
function linkedSkus(value: string | null): string[] {
  const skus = (value ?? '')
    .split(',')
    .map(normalizeCode)
    .filter((sku) => SKU.test(sku));
  return [...new Set(skus)].slice(0, MAX_MOVEMENT_ITEMS);
}

/** `/inventory/movements/new` — stock in / out / adjust, one or many variants (A-19). */
export function StockMovementPage() {
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<MovementResult | null>(null);
  const [initial] = useState<MovementValues>(() => ({
    ...EMPTY,
    items: linkedSkus(params.get('sku')).map((sku) => ({
      variantId: '',
      sku,
      check: true,
      quantity: '1',
      unitCost: '',
    })),
  }));

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    getValues,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<MovementValues>({ resolver: zodResolver(movementSchema), defaultValues: initial });
  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const type = useWatch({ control, name: 'type' });
  const reasonCode = useWatch({ control, name: 'reasonCode' });
  const noteRequired = type.startsWith('ADJUSTMENT_') || reasonCode === 'OTHER';

  const addScanned = (found: LookupResult) => {
    // Seed the line's own lookup so it does not ask the API again.
    queryClient.setQueryData(inventoryKeys.lookup(found.sku), found);
    const items = getValues('items');
    const index = items.findIndex((item) => item.sku === found.sku);
    if (index >= 0) {
      const next = (Number(items[index]?.quantity) || 0) + 1;
      setValue(`items.${index}.quantity`, String(next), { shouldDirty: true });
      setNotice(`${found.sku}: quantity is now ${next}.`);
      return;
    }
    if (items.length >= MAX_MOVEMENT_ITEMS) {
      setNotice(`At most ${MAX_MOVEMENT_ITEMS} items in one movement.`);
      return;
    }
    append({
      variantId: found.variantId,
      sku: found.sku,
      check: true,
      quantity: '1',
      unitCost: '',
    });
    setNotice(`Added ${found.sku}.`);
  };

  const addPasted = (text: string): string | null => {
    const { lines, bad } = parsePastedLines(text);
    const items = getValues('items');
    let added = 0;
    for (const line of lines) {
      const index = items.findIndex((item) => item.sku === line.sku);
      if (index >= 0) {
        const next = (Number(items[index]?.quantity) || 0) + Number(line.quantity);
        setValue(`items.${index}.quantity`, String(next), { shouldDirty: true });
        continue;
      }
      if (items.length + added >= MAX_MOVEMENT_ITEMS) break;
      append(
        { variantId: '', sku: line.sku, check: false, quantity: line.quantity, unitCost: '' },
        { shouldFocus: false },
      );
      added += 1;
    }
    setNotice(`${lines.length} ${lines.length === 1 ? 'line' : 'lines'} read.`);
    return bad.length > 0 ? `Lines not understood: ${bad.join(', ')}.` : null;
  };

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setNotice(null);
    setResult(null);
    // One key per attempt: the API keeps the answer under it, an error too.
    const key = crypto.randomUUID();
    const body = movementBody(values);
    try {
      const done = await withReauth(() => recordMovement(body, key));
      void queryClient.invalidateQueries({ queryKey: inventoryKeys.all() });
      reset(EMPTY);
      setResult(done);
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      const fieldNames: Path<MovementValues>[] = ['type', 'reasonCode', 'note', 'reference'];
      const aliases: Record<string, Path<MovementValues>> = {};
      values.items.forEach((_, i) => {
        fieldNames.push(`items.${i}.quantity`, `items.${i}.unitCost`, `items.${i}.sku`);
        aliases[`items[${i}].quantity`] = `items.${i}.quantity`;
        aliases[`items[${i}].unitCost`] = `items.${i}.unitCost`;
        aliases[`items[${i}].sku`] = `items.${i}.sku`;
        aliases[`items[${i}].variantId`] = `items.${i}.sku`;
        aliases[`items[${i}]`] = `items.${i}.sku`;
      });
      setProblem(applyApiError(error, setError, fieldNames, aliases));
    }
  });

  const reasons = [
    ...SUGGESTED[type],
    ...REASON_CODES.filter((code) => !SUGGESTED[type].includes(code)),
  ] as (typeof REASON_CODES)[number][];

  return (
    <>
      <PageHeader title="Stock movement" back={{ to: '/inventory', label: 'Inventory' }} />
      <LargerScreenNotice />
      {result !== null && <MovementDone result={result} />}
      <Card title="Add items" className="mb-6">
        <ScanField formLabel="Add an item by scan" focusOnMount onFound={addScanned} />
        <p className="mt-2 text-sm text-ink-600" role="status">
          {notice}
        </p>
        <PasteLines onAdd={addPasted} />
      </Card>
      <form onSubmit={submit} noValidate className="space-y-6">
        <FormAlert problem={problem} />
        <Card title="Movement">
          <div className="grid gap-4 md:grid-cols-2">
            <SelectField label="Type" required error={errors.type?.message} {...register('type')}>
              {(Object.keys(TYPE_LABELS) as MovementType[]).map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Reason"
              required
              error={errors.reasonCode?.message}
              {...register('reasonCode')}
            >
              <option value="">Choose a reason</option>
              {reasons.map((code) => (
                <option key={code} value={code}>
                  {REASON_LABELS[code]}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Reference"
              hint="Supplier invoice or GRN number."
              maxLength={64}
              error={errors.reference?.message}
              {...register('reference')}
            />
          </div>
          <NoteField required={noteRequired} error={errors.note?.message} {...register('note')} />
          {isDecrease(type) && (
            <p className="mt-3 text-sm text-ink-600">
              Stock that is reserved for open orders cannot be removed.
            </p>
          )}
        </Card>
        <Card title={`Items (${fields.length})`}>
          {errors.items?.message !== undefined && (
            <p className="mb-3 text-[13px] text-danger-600" role="alert">
              {errors.items.message}
            </p>
          )}
          {errors.items?.root?.message !== undefined && (
            <p className="mb-3 text-[13px] text-danger-600" role="alert">
              {errors.items.root.message}
            </p>
          )}
          {fields.length === 0 ? (
            <p className="text-sm text-ink-600">Scan or paste items to add them here.</p>
          ) : (
            <TableWrap label="Movement items">
              <thead>
                <tr>
                  <th className={th}>Item</th>
                  <th className={th}>Available now</th>
                  <th className={th}>Quantity</th>
                  {type === 'STOCK_IN' && <th className={th}>Unit cost (₹)</th>}
                  <th className={th}>
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {fields.map((field, index) => (
                  <LineRow
                    key={field.id}
                    index={index}
                    sku={field.sku}
                    check={field.check}
                    stockIn={type === 'STOCK_IN'}
                    register={register}
                    errors={errors}
                    onRemove={() => remove(index)}
                  />
                ))}
              </tbody>
            </TableWrap>
          )}
        </Card>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : 'Save movement'}
          </Button>
          <Link to="/inventory" className="inline-flex min-h-12 items-center px-2 text-sm">
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}

/** The note; needed for adjustments and for reason Other (the API refuses it otherwise). */
function NoteField({
  required,
  error,
  ...input
}: ReturnType<UseFormRegister<MovementValues>> & { required: boolean; error?: string }) {
  const id = useId();
  return (
    <div className="mt-4">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink-900">
        Note
        {!required && <span className="ml-1 font-normal text-ink-600">(optional)</span>}
      </label>
      <textarea
        id={id}
        rows={3}
        maxLength={500}
        aria-required={required}
        aria-invalid={error !== undefined ? true : undefined}
        aria-describedby={`${id}-hint${error !== undefined ? ` ${id}-error` : ''}`}
        className={cn(
          'w-full rounded-sm border bg-white p-3 text-base text-ink-900',
          error !== undefined ? 'border-danger-600' : 'border-line-400',
        )}
        {...input}
      />
      <p id={`${id}-hint`} className="mt-1.5 text-[13px] text-ink-600">
        {required ? 'Needed for adjustments and for reason Other. ' : ''}Up to 500 characters. Kept
        in the stock history.
      </p>
      {error !== undefined && (
        <p id={`${id}-error`} className="mt-1.5 text-[13px] text-danger-600">
          {error}
        </p>
      )}
    </div>
  );
}

const cellInput =
  'h-11 w-28 rounded-sm border bg-white px-3 text-base text-ink-900 disabled:bg-stone-100';

function LineRow({
  index,
  sku,
  check,
  stockIn,
  register,
  errors,
  onRemove,
}: {
  index: number;
  sku: string;
  check: boolean;
  stockIn: boolean;
  register: UseFormRegister<MovementValues>;
  errors: FieldErrors<MovementValues>;
  onRemove: () => void;
}) {
  const id = useId();
  const info = useQuery({
    queryKey: inventoryKeys.lookup(sku),
    queryFn: ({ signal }) => lookupCode(sku, signal),
    enabled: check,
    staleTime: 60_000,
  });
  const lineErrors = errors.items?.[index];
  const skuError = lineErrors?.sku?.message;
  const quantityError = lineErrors?.quantity?.message;
  const costError = lineErrors?.unitCost?.message;
  const describe = (own: string | undefined, ownId: string) =>
    [skuError !== undefined ? `${id}-sku` : null, own !== undefined ? ownId : null]
      .filter((v) => v !== null)
      .join(' ') || undefined;

  return (
    <tr>
      <td className={td}>
        <div className="font-semibold">{sku}</div>
        <div className="text-ink-600">
          {!check
            ? 'Checked when you save'
            : info.isPending
              ? 'Looking up…'
              : info.isError
                ? isNotFound(info.error)
                  ? 'No variant has this SKU.'
                  : 'Could not look this up.'
                : variantLabel(info.data)}
        </div>
        {skuError !== undefined && (
          <p id={`${id}-sku`} className="mt-1 text-[13px] text-danger-600">
            {skuError}
          </p>
        )}
      </td>
      <td className={td}>
        {check && info.data !== undefined ? info.data.inventory.available : '—'}
      </td>
      <td className={td}>
        <input
          inputMode="numeric"
          aria-label={`Quantity for ${sku}`}
          aria-invalid={quantityError !== undefined ? true : undefined}
          aria-describedby={describe(quantityError, `${id}-qty`)}
          className={cn(
            cellInput,
            quantityError !== undefined ? 'border-danger-600' : 'border-line-400',
          )}
          {...register(`items.${index}.quantity`)}
        />
        {quantityError !== undefined && (
          <p id={`${id}-qty`} className="mt-1 max-w-xs text-[13px] text-danger-600">
            {quantityError}
          </p>
        )}
      </td>
      {stockIn && (
        <td className={td}>
          <input
            inputMode="decimal"
            aria-label={`Unit cost for ${sku} (optional)`}
            aria-invalid={costError !== undefined ? true : undefined}
            aria-describedby={costError !== undefined ? `${id}-cost` : undefined}
            className={cn(
              cellInput,
              costError !== undefined ? 'border-danger-600' : 'border-line-400',
            )}
            {...register(`items.${index}.unitCost`)}
          />
          {costError !== undefined && (
            <p id={`${id}-cost`} className="mt-1 max-w-xs text-[13px] text-danger-600">
              {costError}
            </p>
          )}
        </td>
      )}
      <td className={td}>
        <Button variant="ghost" size="sm" aria-label={`Remove ${sku}`} onClick={onRemove}>
          Remove
        </Button>
      </td>
    </tr>
  );
}

/** A list copied from a spreadsheet: `SKU, quantity` per line (FR-INV-004 bulk). */
function PasteLines({ onAdd }: { onAdd: (text: string) => string | null }) {
  const id = useId();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-sm font-medium text-wine-800">Paste a list</summary>
      <div className="mt-3 max-w-xl">
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink-900">
          SKU and quantity, one item per line
        </label>
        <textarea
          id={id}
          rows={5}
          value={text}
          aria-describedby={`${id}-hint${error !== null ? ` ${id}-error` : ''}`}
          aria-invalid={error !== null ? true : undefined}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          className="w-full rounded-sm border border-line-400 bg-white p-3 font-mono text-sm"
        />
        <p id={`${id}-hint`} className="mt-1.5 text-[13px] text-ink-600">
          For example: EAR-MEERA-GLD-M, 20. A line without a quantity counts as 1.
        </p>
        {error !== null && (
          <p id={`${id}-error`} className="mt-1.5 text-[13px] text-danger-600">
            {error}
          </p>
        )}
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          onClick={() => {
            const bad = onAdd(text);
            setError(bad);
            if (bad === null) setText('');
          }}
        >
          Add lines
        </Button>
      </div>
    </details>
  );
}

/** The answer of a saved movement: before → after per item, and new low-stock variants. */
function MovementDone({ result }: { result: MovementResult }) {
  const low = new Set(result.lowStock.map((l) => l.variantId));
  return (
    <section aria-label="Movement saved" className="mb-6">
      <FormAlert tone="success" className="mb-3">
        Movement saved for {result.transactions.length}{' '}
        {result.transactions.length === 1 ? 'item' : 'items'}.
        {result.lowStock.length > 0 &&
          ` ${result.lowStock.length} now ${result.lowStock.length === 1 ? 'is' : 'are'} low on stock.`}
      </FormAlert>
      <TableWrap label="Saved changes">
        <thead>
          <tr>
            <th className={th}>SKU</th>
            <th className={th}>On hand before</th>
            <th className={th}>On hand after</th>
            <th className={th}>Available after</th>
          </tr>
        </thead>
        <tbody>
          {result.transactions.map((t) => (
            <tr key={t.id}>
              <td className={td}>
                <Link to={historyPath(t)} className="font-semibold text-wine-800">
                  {t.sku}
                </Link>
                {low.has(t.variantId) && <span className="ml-2 text-warning-700">Low</span>}
              </td>
              <td className={td}>{t.onHandBefore}</td>
              <td className={td}>{t.onHandAfter}</td>
              <td className={td}>{t.availableAfter}</td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </section>
  );
}
