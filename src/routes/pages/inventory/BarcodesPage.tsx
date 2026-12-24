import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';

import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { CheckboxField } from '@/components/ui/Field';
import { ReauthCancelled, useReauth } from '@/features/auth';
import {
  DEFAULT_LABEL_FIELDS,
  downloadLabels,
  FilterLabel,
  filterInputClass,
  inventoryKeys,
  LABEL_FIELD_KEYS,
  LABEL_FIELD_LABELS,
  LABEL_LAYOUT_LABELS,
  LABEL_LAYOUTS,
  labelsFileName,
  listInventory,
  lookupCode,
  MAX_COPIES,
  MAX_LABEL_ITEMS,
  MAX_LABELS_PER_JOB,
  normalizeCode,
  previewLabels,
  ScanField,
  SKU,
  svgDataUrl,
  variantLabel,
  type InventoryItem,
  type LabelFields,
  type LabelItem,
  type LabelLayout,
  type LabelPreview,
  type LabelsBody,
  type LookupResult,
} from '@/features/inventory';
import { LargerScreenNotice } from '@/features/staff';
import { isApiError } from '@/lib/apiClient';
import { cn } from '@/lib/cn';
import { saveBlob } from '@/lib/download';
import { toProblem, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

type Entry =
  | { kind: 'variant'; key: string; variantId: string; sku: string; label: string; copies: string }
  | { kind: 'product'; key: string; productId: string; label: string; copies: string };

const COPIES = /^\d+$/;
const copiesValid = (v: string) => COPIES.test(v) && Number(v) >= 1 && Number(v) <= MAX_COPIES;

function linkedSkus(value: string | null): string[] {
  const skus = (value ?? '')
    .split(',')
    .map(normalizeCode)
    .filter((sku) => SKU.test(sku));
  return [...new Set(skus)].slice(0, MAX_LABEL_ITEMS);
}

const variantEntry = (v: {
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
}): Entry => ({
  kind: 'variant',
  key: `v:${v.variantId}`,
  variantId: v.variantId,
  sku: v.sku,
  label: variantLabel(v),
  copies: '1',
});

/** `/barcodes` — label queue, preview and PDF (ADMIN_SITEMAP.md A-21, D-29). */
export function BarcodesPage() {
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const canPrint = usePermission('barcodes.create');
  const canFind = usePermission('inventory.view');
  const layoutId = useId();
  const startId = useId();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [layout, setLayout] = useState<LabelLayout>('THERMAL_50x25');
  const [start, setStart] = useState('1');
  const [fields, setFields] = useState<LabelFields>(DEFAULT_LABEL_FIELDS);
  const [preview, setPreview] = useState<LabelPreview | null>(null);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [startError, setStartError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<'preview' | 'print' | null>(null);
  const [linked] = useState(() => linkedSkus(params.get('sku')));

  // SKUs handed over from the stock pages (`?sku=A,B`) are looked up once and queued.
  useEffect(() => {
    if (linked.length === 0 || !canFind) return;
    let active = true;
    void Promise.allSettled(
      linked.map((sku) =>
        queryClient.fetchQuery({
          queryKey: inventoryKeys.lookup(sku),
          queryFn: ({ signal }) => lookupCode(sku, signal),
        }),
      ),
    ).then((results) => {
      if (!active) return;
      const found = results
        .filter((r): r is PromiseFulfilledResult<LookupResult> => r.status === 'fulfilled')
        .map((r) => variantEntry(r.value));
      const missing = linked.length - found.length;
      setEntries((current) => [
        ...current,
        ...found.filter((e) => !current.some((c) => c.key === e.key)),
      ]);
      if (missing > 0) setNotice(`${missing} linked SKU could not be found.`);
    });
    return () => {
      active = false;
    };
  }, [linked, canFind, queryClient]);

  const changed = () => {
    setPreview(null);
    setProblem(null);
  };

  const add = (entry: Entry) => {
    changed();
    const name = entry.kind === 'variant' ? entry.sku : entry.label;
    const index = entries.findIndex((e) => e.key === entry.key);
    if (index >= 0) {
      const copies = String(Math.min(MAX_COPIES, (Number(entries[index]?.copies) || 0) + 1));
      setEntries(entries.map((e, i) => (i === index ? { ...e, copies } : e)));
      setNotice(`${name}: ${copies} copies.`);
      return;
    }
    if (entries.length >= MAX_LABEL_ITEMS) {
      setNotice(`At most ${MAX_LABEL_ITEMS} lines in one job.`);
      return;
    }
    setEntries([...entries, entry]);
    setNotice(`Added ${name}.`);
  };

  const setCopies = (index: number, copies: string) => {
    changed();
    setRowErrors((errors) => {
      const next = { ...errors };
      delete next[index];
      return next;
    });
    setEntries((current) => current.map((e, i) => (i === index ? { ...e, copies } : e)));
  };

  const removeAt = (index: number) => {
    changed();
    setRowErrors({});
    setEntries((current) => current.filter((_, i) => i !== index));
  };

  const knownTotal = entries.reduce(
    (sum, e) => sum + (e.kind === 'variant' && copiesValid(e.copies) ? Number(e.copies) : 0),
    0,
  );

  /** Checks the job before it is sent; returns the body or null. */
  const buildBody = (): LabelsBody | null => {
    const errors: Record<number, string> = {};
    entries.forEach((e, i) => {
      if (!copiesValid(e.copies)) errors[i] = `Enter a whole number from 1 to ${MAX_COPIES}.`;
    });
    setRowErrors(errors);
    let startOk = true;
    if (layout === 'A4_SHEET_65') {
      const n = Number(start);
      startOk = COPIES.test(start) && n >= 1 && n <= 65;
      setStartError(startOk ? null : 'Enter a position from 1 to 65.');
    } else {
      setStartError(null);
    }
    if (entries.length === 0) {
      setProblem({ message: 'Add at least one variant to the queue.', requestId: null });
      return null;
    }
    if (Object.keys(errors).length > 0 || !startOk) return null;
    if (knownTotal > MAX_LABELS_PER_JOB) {
      setProblem({
        message: `At most ${MAX_LABELS_PER_JOB} labels in one job; split it into smaller jobs.`,
        requestId: null,
      });
      return null;
    }
    const items: LabelItem[] = entries.map((e) =>
      e.kind === 'variant'
        ? { variantId: e.variantId, copies: Number(e.copies) }
        : { productId: e.productId, allVariants: true, copiesEach: Number(e.copies) },
    );
    return {
      layout,
      items,
      fields,
      ...(layout === 'A4_SHEET_65' ? { startPosition: Number(start) } : {}),
    };
  };

  /** Row errors from the API (`items[2].variantId`), the rest at the top. */
  const showError = (error: unknown) => {
    if (error instanceof ReauthCancelled) return;
    const rows: Record<number, string> = {};
    const other: string[] = [];
    if (isApiError(error) && error.status === 422) {
      for (const detail of error.details) {
        const match = /^items\[(\d+)\]/.exec(detail.field ?? '');
        if (match !== null) rows[Number(match[1])] = detail.message;
        else if (detail.field === 'startPosition') setStartError(detail.message);
        else other.push(detail.message);
      }
      setRowErrors(rows);
      if (other.length > 0) setProblem({ message: other.join(' '), requestId: null });
      else if (Object.keys(rows).length === 0) setProblem(toProblem(error));
      return;
    }
    setProblem(toProblem(error));
  };

  const runPreview = async () => {
    setProblem(null);
    const body = buildBody();
    if (body === null) return;
    setBusy('preview');
    try {
      setPreview(await withReauth(() => previewLabels(body)));
    } catch (error) {
      showError(error);
    } finally {
      setBusy(null);
    }
  };

  const runPrint = async () => {
    setProblem(null);
    const body = buildBody();
    if (body === null) return;
    setBusy('print');
    try {
      const pdf = await withReauth(() => downloadLabels(body));
      saveBlob(pdf, labelsFileName(new Date()));
      setNotice('The label PDF is downloading.');
      // Printing gives a variant without a barcode its SKU as barcode.
      void queryClient.invalidateQueries({ queryKey: inventoryKeys.all() });
    } catch (error) {
      showError(error);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader title="Barcodes & labels" />
      <LargerScreenNotice />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <Card title="Add variants">
            {canFind ? (
              <>
                <ScanField
                  formLabel="Add a variant by scan"
                  focusOnMount
                  onFound={(v) => add(variantEntry(v))}
                />
                <VariantSearch onAdd={add} />
              </>
            ) : (
              <p className="text-sm text-ink-600">
                Finding variants needs access to inventory. Ask an administrator for it.
              </p>
            )}
            <p className="mt-2 text-sm text-ink-600" role="status">
              {notice}
            </p>
          </Card>
          <Card title={`Print queue (${entries.length})`}>
            {entries.length === 0 ? (
              <p className="text-sm text-ink-600">The queue is empty.</p>
            ) : (
              <>
                <TableWrap label="Print queue">
                  <thead>
                    <tr>
                      <th className={th}>Item</th>
                      <th className={th}>Copies</th>
                      <th className={th}>
                        <span className="sr-only">Remove</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((entry, index) => (
                      <QueueRow
                        key={entry.key}
                        entry={entry}
                        error={rowErrors[index]}
                        onCopies={(copies) => setCopies(index, copies)}
                        onRemove={() => removeAt(index)}
                      />
                    ))}
                  </tbody>
                </TableWrap>
                <p className="mt-2 text-sm text-ink-600">
                  {knownTotal} labels for single variants
                  {entries.some((e) => e.kind === 'product') ? ', plus whole products' : ''}. At
                  most {MAX_LABELS_PER_JOB} per job.
                </p>
              </>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Layout">
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-ink-900">Label stock</legend>
              <div className="space-y-2">
                {LABEL_LAYOUTS.map((key) => (
                  <div key={key} className="flex items-center gap-3">
                    <input
                      type="radio"
                      id={`${layoutId}-${key}`}
                      name="layout"
                      value={key}
                      checked={layout === key}
                      onChange={() => {
                        changed();
                        setLayout(key);
                      }}
                      className="h-5 w-5 accent-wine-700"
                    />
                    <label htmlFor={`${layoutId}-${key}`} className="text-sm">
                      {LABEL_LAYOUT_LABELS[key]}
                    </label>
                  </div>
                ))}
              </div>
            </fieldset>
            {layout === 'A4_SHEET_65' && (
              <div className="mt-4">
                <label htmlFor={startId} className="mb-1.5 block text-sm font-medium text-ink-900">
                  Start at position
                </label>
                <input
                  id={startId}
                  inputMode="numeric"
                  value={start}
                  aria-invalid={startError !== null ? true : undefined}
                  aria-describedby={`${startId}-hint${startError !== null ? ` ${startId}-error` : ''}`}
                  onChange={(event) => {
                    changed();
                    setStart(event.target.value);
                    setStartError(null);
                  }}
                  className={cn(
                    'h-12 w-28 rounded-sm border bg-white px-3 text-base',
                    startError !== null ? 'border-danger-600' : 'border-line-400',
                  )}
                />
                <p id={`${startId}-hint`} className="mt-1.5 text-[13px] text-ink-600">
                  1–65, to reuse a sheet that is partly used (5 across, 13 down).
                </p>
                {startError !== null && (
                  <p id={`${startId}-error`} className="mt-1.5 text-[13px] text-danger-600">
                    {startError}
                  </p>
                )}
              </div>
            )}
            <fieldset className="mt-5">
              <legend className="mb-2 text-sm font-medium text-ink-900">Show on the label</legend>
              <div className="space-y-2">
                {LABEL_FIELD_KEYS.map((key) => (
                  <CheckboxField
                    key={key}
                    label={LABEL_FIELD_LABELS[key]}
                    checked={fields[key]}
                    onChange={(event) => {
                      changed();
                      setFields((f) => ({ ...f, [key]: event.target.checked }));
                    }}
                  />
                ))}
              </div>
              <p className="mt-2 text-[13px] text-ink-600">
                The barcode is Code 128 of the variant&apos;s barcode, or its SKU when it has none.
              </p>
            </fieldset>
          </Card>
          <FormAlert problem={problem} />
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => void runPreview()} disabled={busy !== null}>
              {busy === 'preview' ? 'Preparing…' : 'Preview'}
            </Button>
            {canPrint && (
              <Button onClick={() => void runPrint()} disabled={busy !== null}>
                {busy === 'print' ? 'Making PDF…' : 'Download PDF'}
              </Button>
            )}
          </div>
          {!canPrint && (
            <p className="text-sm text-ink-600">You can preview labels but not print them.</p>
          )}
        </div>
      </div>
      {preview !== null && <PreviewPanel preview={preview} />}
    </>
  );
}

function QueueRow({
  entry,
  error,
  onCopies,
  onRemove,
}: {
  entry: Entry;
  error: string | undefined;
  onCopies: (copies: string) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const name = entry.kind === 'variant' ? entry.sku : entry.label;
  return (
    <tr>
      <td className={td}>
        {entry.kind === 'variant' ? (
          <>
            <div className="font-semibold">{entry.sku}</div>
            <div className="text-ink-600">{entry.label}</div>
          </>
        ) : (
          <>
            <div className="font-semibold">{entry.label}</div>
            <div className="text-ink-600">All variants of this product</div>
          </>
        )}
      </td>
      <td className={td}>
        <input
          inputMode="numeric"
          value={entry.copies}
          aria-label={
            entry.kind === 'variant' ? `Copies of ${name}` : `Copies of each variant of ${name}`
          }
          aria-invalid={error !== undefined ? true : undefined}
          aria-describedby={error !== undefined ? `${id}-error` : undefined}
          onChange={(event) => onCopies(event.target.value)}
          className={cn(
            'h-11 w-24 rounded-sm border bg-white px-3 text-base',
            error !== undefined ? 'border-danger-600' : 'border-line-400',
          )}
        />
        {error !== undefined && (
          <p id={`${id}-error`} className="mt-1 max-w-xs text-[13px] text-danger-600">
            {error}
          </p>
        )}
      </td>
      <td className={td}>
        <Button variant="ghost" size="sm" aria-label={`Remove ${name}`} onClick={onRemove}>
          Remove
        </Button>
      </td>
    </tr>
  );
}

/** Search by product, variant or SKU (`GET /admin/inventory?q=`, first 10 matches). */
function VariantSearch({ onAdd }: { onAdd: (entry: Entry) => void }) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const results = useQuery({
    queryKey: inventoryKeys.list({ q, limit: 10, purpose: 'labels' }),
    queryFn: ({ signal }) => listInventory({ q, limit: 10 }, signal),
    enabled: q !== '',
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setQ(text.trim().slice(0, 100));
  };
  const products = new Map<string, InventoryItem>();
  for (const item of results.data?.items ?? []) {
    if (!products.has(item.productId)) products.set(item.productId, item);
  }
  return (
    <div className="mt-5">
      <form
        role="search"
        aria-label="Search variants"
        onSubmit={submit}
        className="flex flex-wrap items-end gap-3"
      >
        <FilterLabel label="Search by name">
          <input
            type="search"
            value={text}
            maxLength={100}
            onChange={(event) => setText(event.target.value)}
            placeholder="Product, variant or SKU"
            className={filterInputClass}
          />
        </FilterLabel>
        <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          Search
        </button>
      </form>
      {q !== '' &&
        (results.isPending ? (
          <p className="mt-3 text-sm text-ink-600">Searching…</p>
        ) : results.isError ? (
          <p className="mt-3 text-sm text-danger-600" role="alert">
            {toProblem(results.error).message}
          </p>
        ) : results.data.items.length === 0 ? (
          <p className="mt-3 text-sm text-ink-600">Nothing matches “{q}”.</p>
        ) : (
          <ul
            aria-label="Search results"
            className="mt-3 divide-y divide-line-200 border border-line-200"
          >
            {results.data.items.map((item) => (
              <li
                key={item.variantId}
                className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm"
              >
                <span>
                  <span className="font-semibold">{item.sku}</span> · {variantLabel(item)}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Add ${item.sku}`}
                  onClick={() => onAdd(variantEntry(item))}
                >
                  Add
                </Button>
              </li>
            ))}
            {[...products.values()].map((item) => (
              <li
                key={`p-${item.productId}`}
                className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm"
              >
                <span>All variants of {item.productName}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Add all variants of ${item.productName}`}
                  onClick={() =>
                    onAdd({
                      kind: 'product',
                      key: `p:${item.productId}`,
                      productId: item.productId,
                      label: item.productName,
                      copies: '1',
                    })
                  }
                >
                  Add all
                </Button>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}

/** What the API will print: one card per variant, at the label's size ratio. */
function PreviewPanel({ preview }: { preview: LabelPreview }) {
  const ratio = preview.labelSizeMm.width / preview.labelSizeMm.height;
  return (
    <section aria-label="Label preview" className="mt-8">
      <h2 className="mb-1 text-2xl">Preview</h2>
      <p className="mb-4 text-sm text-ink-600" aria-live="polite">
        {preview.totalLabels} {preview.totalLabels === 1 ? 'label' : 'labels'} ·{' '}
        {LABEL_LAYOUT_LABELS[preview.layout]}
      </p>
      {preview.warnings.length > 0 && (
        <FormAlert tone="info" className="mb-4">
          <ul className="list-disc space-y-1 pl-5">
            {preview.warnings.map((w, i) => {
              const sku = preview.labels.find((l) => l.variantId === w.variantId)?.sku ?? '';
              return (
                <li key={`${w.variantId}-${w.code}-${i}`}>
                  {sku !== '' ? `${sku}: ` : ''}
                  {w.message}
                </li>
              );
            })}
          </ul>
        </FormAlert>
      )}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {preview.labels.map((label) => (
          <li key={label.variantId}>
            <div
              className="flex flex-col justify-between border border-line-400 bg-white p-2"
              style={{ aspectRatio: String(ratio) }}
            >
              <div className="text-[11px] leading-tight">
                {label.lines.map((line, i) => (
                  <div key={i} className={i === 0 ? 'font-semibold' : undefined}>
                    {line}
                  </div>
                ))}
              </div>
              <img
                src={svgDataUrl(label.svg)}
                alt={`Barcode ${label.encodedValue}`}
                className="mx-auto max-h-[45%] max-w-full"
              />
              {label.caption !== null && (
                <div className="text-center font-mono text-[11px]">{label.caption}</div>
              )}
            </div>
            <p className="mt-1 text-[13px] text-ink-600">
              {label.sku} · {label.copies} {label.copies === 1 ? 'copy' : 'copies'}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
