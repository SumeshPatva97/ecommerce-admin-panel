import { useQueries, useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/Button';
import { listCollections, searchPickerProducts } from '@/features/catalog';
import {
  getProduct,
  LOOKUP_STALE,
  productKeys,
  useBrandOptions,
  useCategoryOptions,
} from '@/features/products';
import { usePermission } from '@/lib/permissions';

import { marketingKeys } from '../keys';
import type { TargetKind } from '../types';

const NOUN: Record<TargetKind, string> = {
  PRODUCT: 'product',
  CATEGORY: 'category',
  BRAND: 'brand',
  COLLECTION: 'collection',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Names of chosen products fetched one by one; more than this show as ids. */
const PRODUCT_NAME_LOOKUPS = 25;

const inputClass =
  'h-11 w-full rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';
const labelClass = 'mb-1.5 block text-sm font-medium text-ink-900';

type Option = { id: string; label: string; name: string };

type FieldProps = {
  kind: TargetKind;
  legend: string;
  hint?: ReactNode;
  value: string[];
  onChange: (ids: string[]) => void;
  error?: string;
  disabled?: boolean;
};

/**
 * A list of products, categories, brands or collections chosen by name. Choosing needs the
 * module's `.view` permission (its own admin list is searched); without it an id can be pasted.
 */
export function TargetListField(props: FieldProps) {
  switch (props.kind) {
    case 'PRODUCT':
      return <ProductTargets {...props} />;
    case 'CATEGORY':
      return <CategoryTargets {...props} />;
    case 'BRAND':
      return <BrandTargets {...props} />;
    case 'COLLECTION':
      return <CollectionTargets {...props} />;
  }
}

function CategoryTargets(props: FieldProps) {
  const categories = useCategoryOptions();
  const options = categories.data?.map((c) => ({ id: c.id, label: c.label, name: c.name }));
  return (
    <TargetShell
      {...props}
      names={namesOf(options)}
      adder={
        categories.allowed ? (
          <OptionAdder
            {...props}
            options={options}
            pending={categories.isPending}
            failed={categories.isError}
          />
        ) : (
          <IdAdder {...props} />
        )
      }
    />
  );
}

function BrandTargets(props: FieldProps) {
  const brands = useBrandOptions();
  const options = brands.data?.map((b) => ({
    id: b.id,
    label: b.status === 'INACTIVE' ? `${b.name} (inactive)` : b.name,
    name: b.name,
  }));
  return (
    <TargetShell
      {...props}
      names={namesOf(options)}
      adder={
        brands.allowed ? (
          <OptionAdder
            {...props}
            options={options}
            pending={brands.isPending}
            failed={brands.isError}
          />
        ) : (
          <IdAdder {...props} />
        )
      }
    />
  );
}

function CollectionTargets(props: FieldProps) {
  const allowed = usePermission('collections.view');
  const collections = useQuery({
    queryKey: marketingKeys.lookups.collections(),
    // The first 100 by the API's default order (the most a page holds).
    queryFn: async ({ signal }) => (await listCollections({ limit: 100 }, signal)).items,
    staleTime: LOOKUP_STALE,
    enabled: allowed,
  });
  const options = collections.data?.map((c) => ({
    id: c.id,
    label: c.status === 'INACTIVE' ? `${c.name} (inactive)` : c.name,
    name: c.name,
  }));
  return (
    <TargetShell
      {...props}
      names={namesOf(options)}
      adder={
        allowed ? (
          <OptionAdder
            {...props}
            options={options}
            pending={collections.isPending}
            failed={collections.isError}
          />
        ) : (
          <IdAdder {...props} />
        )
      }
    />
  );
}

function ProductTargets(props: FieldProps) {
  const allowed = usePermission('products.view');
  const [found, setFound] = useState<ReadonlyMap<string, string>>(new Map());
  const unknown = props.value.filter((id) => !found.has(id)).slice(0, PRODUCT_NAME_LOOKUPS);
  const named = useQueries({
    queries: unknown.map((id) => ({
      queryKey: productKeys.detail(id),
      queryFn: ({ signal }: { signal: AbortSignal }) => getProduct(id, signal),
      staleTime: LOOKUP_STALE,
      enabled: allowed,
      retry: false,
    })),
  });
  const names = new Map(found);
  named.forEach((result, index) => {
    const id = unknown[index];
    if (id !== undefined && result.data !== undefined) names.set(id, result.data.name);
  });
  return (
    <TargetShell
      {...props}
      names={names}
      adder={
        allowed ? (
          <ProductAdder
            {...props}
            onFound={(rows) =>
              setFound((current) => {
                const next = new Map(current);
                for (const row of rows) next.set(row.id, row.name);
                return next;
              })
            }
          />
        ) : (
          <IdAdder {...props} />
        )
      }
    />
  );
}

function namesOf(options: Option[] | undefined): ReadonlyMap<string, string> {
  return new Map((options ?? []).map((o) => [o.id, o.name]));
}

function TargetShell({
  kind,
  legend,
  hint,
  value,
  onChange,
  error,
  disabled = false,
  names,
  adder,
}: FieldProps & { names: ReadonlyMap<string, string>; adder: ReactNode }) {
  const id = useId();
  const describedBy =
    [hint !== undefined ? `${id}-hint` : null, error !== undefined ? `${id}-error` : null]
      .filter((v) => v !== null)
      .join(' ') || undefined;
  const nameOf = (target: string) =>
    names.get(target) ?? `Unknown ${NOUN[kind]} (${target.slice(0, 8)}…)`;
  return (
    <fieldset aria-describedby={describedBy} disabled={disabled} className="min-w-0 space-y-3">
      <legend className="text-sm font-medium text-ink-900">{legend}</legend>
      {hint !== undefined && (
        <p id={`${id}-hint`} className="text-[13px] text-ink-600">
          {hint}
        </p>
      )}
      {value.length === 0 ? (
        <p className="text-sm text-ink-600">None chosen.</p>
      ) : (
        <ul aria-label={`${legend}: chosen`} className="flex flex-wrap gap-2">
          {value.map((target) => (
            <li
              key={target}
              className="inline-flex max-w-full items-center gap-1 rounded-sm border border-line-200 bg-stone-100 py-1 pl-3 pr-1 text-sm"
            >
              <span className="break-all">{nameOf(target)}</span>
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${nameOf(target)}`}
                  onClick={() => onChange(value.filter((v) => v !== target))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-ink-600 hover:text-ink-900"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabled && adder}
      {error !== undefined && (
        <p id={`${id}-error`} className="text-[13px] text-danger-600">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function OptionAdder({
  kind,
  legend,
  value,
  onChange,
  options,
  pending,
  failed,
}: FieldProps & { options: Option[] | undefined; pending: boolean; failed: boolean }) {
  const selectId = useId();
  const [choice, setChoice] = useState('');
  const free = (options ?? []).filter((o) => !value.includes(o.id));
  const noun = NOUN[kind];
  const add = () => {
    if (choice === '' || value.includes(choice)) return;
    onChange([...value, choice]);
    setChoice('');
  };
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1 basis-56">
        <label htmlFor={selectId} className={labelClass}>
          Choose a {noun}
        </label>
        <select
          id={selectId}
          value={choice}
          onChange={(event) => setChoice(event.target.value)}
          className={inputClass}
        >
          <option value="">
            {pending
              ? 'Loading…'
              : failed
                ? 'Could not load the list'
                : free.length === 0
                  ? 'Nothing left to choose'
                  : `Choose a ${noun}`}
          </option>
          {free.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <Button
        variant="secondary"
        size="sm"
        className="min-h-11"
        aria-label={`Add to ${legend}`}
        disabled={choice === ''}
        onClick={add}
      >
        Add
      </Button>
    </div>
  );
}

function IdAdder({ kind, legend, value, onChange }: FieldProps) {
  const inputId = useId();
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const noun = NOUN[kind];
  const add = () => {
    const id = draft.trim().toLowerCase();
    if (!UUID.test(id)) {
      setProblem(`Paste a valid ${noun} ID.`);
      return;
    }
    setProblem(null);
    setDraft('');
    if (!value.includes(id)) onChange([...value, id]);
  };
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1 basis-56">
        <label htmlFor={inputId} className={labelClass}>
          {noun[0]?.toUpperCase()}
          {noun.slice(1)} ID
        </label>
        <input
          id={inputId}
          value={draft}
          aria-invalid={problem !== null ? true : undefined}
          aria-describedby={`${inputId}-hint${problem !== null ? ` ${inputId}-error` : ''}`}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add();
            }
          }}
          className={inputClass}
        />
        <p id={`${inputId}-hint`} className="mt-1.5 text-[13px] text-ink-600">
          You cannot browse {noun === 'category' ? 'categories' : `${noun}s`} here; paste the ID.
        </p>
        {problem !== null && (
          <p id={`${inputId}-error`} className="mt-1.5 text-[13px] text-danger-600">
            {problem}
          </p>
        )}
      </div>
      <Button
        variant="secondary"
        size="sm"
        className="min-h-11"
        aria-label={`Add to ${legend}`}
        onClick={add}
      >
        Add
      </Button>
    </div>
  );
}

function ProductAdder({
  legend,
  value,
  onChange,
  onFound,
}: FieldProps & { onFound: (rows: { id: string; name: string }[]) => void }) {
  const searchId = useId();
  const selectId = useId();
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState<string | null>(null);
  const [choice, setChoice] = useState('');
  const results = useQuery({
    queryKey: marketingKeys.lookups.products(q ?? ''),
    queryFn: async ({ signal }) => {
      const { items } = await searchPickerProducts(
        { limit: 20, ...(q !== null && q !== '' ? { q } : {}) },
        signal,
      );
      return items;
    },
    enabled: q !== null,
    staleTime: LOOKUP_STALE,
  });
  const free = (results.data ?? []).filter((p) => !value.includes(p.id));
  const find = () => {
    setChoice('');
    setQ(draft.trim());
  };
  const add = () => {
    const row = free.find((p) => p.id === choice);
    if (row === undefined) return;
    onFound([row]);
    onChange([...value, row.id]);
    setChoice('');
  };
  return (
    <div className="space-y-2">
      <div>
        <label htmlFor={searchId} className={labelClass}>
          Find a product
        </label>
        <div className="flex gap-2">
          <input
            id={searchId}
            type="search"
            value={draft}
            maxLength={100}
            placeholder="Product name"
            className={inputClass}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                find();
              }
            }}
          />
          <Button
            variant="secondary"
            size="sm"
            className="min-h-11"
            aria-label={`Find products for ${legend}`}
            onClick={find}
          >
            Find
          </Button>
        </div>
      </div>
      {q !== null && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-56">
            <label htmlFor={selectId} className={labelClass}>
              Choose a product
            </label>
            <select
              id={selectId}
              value={choice}
              onChange={(event) => setChoice(event.target.value)}
              className={inputClass}
            >
              <option value="">
                {results.isPending
                  ? 'Loading…'
                  : results.isError
                    ? 'Could not load the list'
                    : free.length === 0
                      ? 'Nothing found'
                      : 'Choose a product'}
              </option>
              {free.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.status === 'ACTIVE' ? p.name : `${p.name} (${p.status.toLowerCase()})`}
                </option>
              ))}
            </select>
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="min-h-11"
            aria-label={`Add to ${legend}`}
            disabled={choice === ''}
            onClick={add}
          >
            Add
          </Button>
        </div>
      )}
    </div>
  );
}
