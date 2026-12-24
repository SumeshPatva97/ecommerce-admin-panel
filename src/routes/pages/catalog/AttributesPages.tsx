import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonClasses } from '@/components/ui/Button';
import { CheckboxField, SelectField, TextField } from '@/components/ui/Field';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import {
  attributeBody,
  attributeSchema,
  attributeValueBody,
  attributeValues,
  attributeValueSchema,
  attributeValueValues,
  catalogKeys,
  createAttribute,
  createAttributeValue,
  deleteAttribute,
  deleteAttributeValue,
  DISPLAY_TYPE_LABELS,
  DISPLAY_TYPES,
  FilterSelect,
  getAttribute,
  listAttributes,
  listAttributeValues,
  MasterFilters,
  MasterStatusBadge,
  restoreAttribute,
  updateAttribute,
  updateAttributeValue,
  useListParams,
  type Attribute,
  type AttributeValue,
  type AttributeValues,
  type AttributeValueValues,
} from '@/features/catalog';
import { LargerScreenNotice } from '@/features/staff';
import { isNotFound, STALE } from '@/lib/apiClient';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

import { NotFoundPage } from '../ErrorPages';
import { RecordActions } from './RecordActions';

const YES_NO = [
  { value: '', label: 'All' },
  { value: 'true', label: 'Yes' },
  { value: 'false', label: 'No' },
];

const readFlag = (value: string | undefined): 'true' | 'false' | undefined =>
  value === 'true' || value === 'false' ? value : undefined;

/** `/attributes` — attributes with their flags; search, filters and page live in the address. */
export function AttributesListPage() {
  const { page, q, status, filters, update, hrefFor, filtered } = useListParams('/attributes', [
    'isVariantAxis',
    'isFilterable',
  ]);
  const canCreate = usePermission('attributes.create');
  const isVariantAxis = readFlag(filters.isVariantAxis);
  const isFilterable = readFlag(filters.isFilterable);
  const query = {
    page,
    ...(q !== '' ? { q } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(isVariantAxis !== undefined ? { isVariantAxis } : {}),
    ...(isFilterable !== undefined ? { isFilterable } : {}),
  };
  const attributes = useQuery({
    queryKey: catalogKeys.attributes.list(query),
    queryFn: ({ signal }) => listAttributes(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Attributes"
        actions={
          canCreate ? (
            <Link to="/attributes/new" className={buttonClasses({ size: 'sm' })}>
              New attribute
            </Link>
          ) : undefined
        }
      />
      <LargerScreenNotice />
      <MasterFilters
        label="Filter attributes"
        q={q}
        status={status}
        placeholder="Name or code"
        onChange={update}
      >
        <FilterSelect
          label="Variant axis"
          value={isVariantAxis ?? ''}
          onChange={(value) => update({ isVariantAxis: value })}
          options={YES_NO}
        />
        <FilterSelect
          label="Filterable"
          value={isFilterable ?? ''}
          onChange={(value) => update({ isFilterable: value })}
          options={YES_NO}
        />
      </MasterFilters>
      {attributes.isPending ? (
        <Skeleton className="h-64" />
      ) : attributes.isError ? (
        <ErrorState error={attributes.error} onRetry={() => void attributes.refetch()} />
      ) : attributes.data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No attributes match these filters' : 'No attributes yet'}>
          {filtered ? 'Try another search or clear the filters.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {attributes.data.meta?.totalItems ?? attributes.data.items.length} attributes
          </p>
          <TableWrap label="Attributes">
            <thead>
              <tr>
                <th className={th}>Attribute</th>
                <th className={th}>Shown as</th>
                <th className={th}>Use</th>
                <th className={th}>Values</th>
                <th className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {attributes.data.items.map((a) => (
                <tr key={a.id}>
                  <td className={td}>
                    <Link to={`/attributes/${a.id}`} className="font-semibold text-wine-800">
                      {a.name}
                    </Link>
                    <div className="text-ink-600">{a.code}</div>
                  </td>
                  <td className={td}>{DISPLAY_TYPE_LABELS[a.displayType]}</td>
                  <td className={td}>
                    <span className="flex flex-wrap gap-1">
                      {a.isVariantAxis && <Badge tone="info">Variant axis</Badge>}
                      {a.isFilterable && <Badge tone="muted">Filterable</Badge>}
                      {a.isVisibleOnPdp && <Badge tone="muted">On product page</Badge>}
                    </span>
                  </td>
                  <td className={td}>{a.valueCount ?? '—'}</td>
                  <td className={td}>
                    <MasterStatusBadge status={a.status} deletedAt={a.deletedAt} />
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination
            page={page}
            totalPages={attributes.data.meta?.totalPages ?? 1}
            hrefFor={hrefFor}
          />
        </>
      )}
    </>
  );
}

/** `/attributes/new` and `/attributes/:attributeId` — the attribute and its values. */
export function AttributeEditPage() {
  const { attributeId } = useParams();
  const attribute = useQuery({
    queryKey: catalogKeys.attributes.detail(attributeId ?? ''),
    queryFn: ({ signal }) => getAttribute(attributeId ?? '', signal),
    enabled: attributeId !== undefined,
  });
  if (attributeId !== undefined && attribute.isPending) return <Skeleton className="h-96" />;
  if (attribute.isError) {
    if (isNotFound(attribute.error)) return <NotFoundPage />;
    return <ErrorState error={attribute.error} onRetry={() => void attribute.refetch()} />;
  }
  return <AttributeForm key={attributeId ?? 'new'} attribute={attribute.data ?? null} />;
}

const ATTRIBUTE_FIELDS = [
  'name',
  'code',
  'displayType',
  'isVariantAxis',
  'unit',
  'sortOrder',
] as const;

function AttributeForm({ attribute }: { attribute: Attribute | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const creating = attribute === null;
  const canCreate = usePermission('attributes.create');
  const canUpdate = usePermission('attributes.update');
  const canDelete = usePermission('attributes.delete');
  const deleted = attribute?.deletedAt != null;
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [saved, setSaved] = useState<string | null>(
    (location.state as { saved?: string } | null)?.saved ?? null,
  );

  const lock = creating
    ? canCreate
      ? null
      : 'You cannot create attributes.'
    : deleted
      ? 'This attribute is deleted. Restore it to make changes.'
      : canUpdate
        ? null
        : 'You can see this attribute but not change it.';
  const readOnly = lock !== null;

  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AttributeValues>({
    resolver: zodResolver(attributeSchema),
    defaultValues: attributeValues(attribute),
  });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: catalogKeys.attributes.all() });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setSaved(null);
    try {
      if (creating) {
        const created = await withReauth(() => createAttribute(attributeBody(values, true)));
        refresh();
        void navigate(`/attributes/${created.id}`, {
          replace: true,
          state: { saved: 'Attribute created. Now add its values.' },
        });
        return;
      }
      const updated = await withReauth(() =>
        updateAttribute(attribute.id, attributeBody(values, false)),
      );
      reset(attributeValues(updated));
      refresh();
      setSaved('Changes saved.');
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, ATTRIBUTE_FIELDS));
    }
  });

  return (
    <>
      <PageHeader
        title={creating ? 'New attribute' : attribute.name}
        back={{ to: '/attributes', label: 'Attributes' }}
        status={
          attribute !== null ? (
            <MasterStatusBadge status={attribute.status} deletedAt={attribute.deletedAt} />
          ) : undefined
        }
        actions={
          attribute !== null ? (
            <RecordActions
              noun="attribute"
              name={attribute.name}
              deleted={deleted}
              allowed={canDelete}
              consequences={[
                'Its storefront filter disappears.',
                'An attribute used by products, variants or category rules cannot be deleted; deactivate it instead.',
              ]}
              onDelete={async () => {
                await deleteAttribute(attribute.id);
                refresh();
                void navigate('/attributes', { replace: true });
              }}
              onRestore={async () => {
                await restoreAttribute(attribute.id);
                refresh();
                setSaved('Attribute restored.');
              }}
              onRestoreFailed={setProblem}
            />
          ) : undefined
        }
      />
      <LargerScreenNotice />
      {lock !== null && (
        <FormAlert tone="info" className="mb-6">
          {lock}
        </FormAlert>
      )}
      <div className="max-w-4xl space-y-6">
        <form onSubmit={submit} noValidate className="space-y-6">
          <FormAlert problem={problem} />
          {saved !== null && <FormAlert tone="success">{saved}</FormAlert>}
          <Card title="Details">
            <fieldset disabled={readOnly} className="space-y-4">
              <TextField
                label="Name"
                required
                maxLength={80}
                error={errors.name?.message}
                {...register('name')}
              />
              {creating ? (
                <TextField
                  label="Code"
                  hint="The filter key in storefront addresses (e.g. material). Lowercase letters, digits and _. Leave empty to make one from the name. It cannot be changed later."
                  error={errors.code?.message}
                  {...register('code')}
                />
              ) : (
                <p className="text-sm">
                  <span className="text-ink-600">Code:</span> {attribute.code}
                  <span className="text-ink-600"> · cannot be changed</span>
                </p>
              )}
              <SelectField
                label="Shown as"
                required
                error={errors.displayType?.message}
                {...register('displayType')}
              >
                {DISPLAY_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {DISPLAY_TYPE_LABELS[type]}
                  </option>
                ))}
              </SelectField>
              <TextField
                label="Unit"
                hint="For example mm or g."
                maxLength={20}
                className="max-w-xs"
                error={errors.unit?.message}
                {...register('unit')}
              />
              <TextField
                label="Sort order"
                inputMode="numeric"
                hint="Lower numbers come first."
                className="max-w-xs"
                error={errors.sortOrder?.message}
                {...register('sortOrder')}
              />
              <CheckboxField
                label="Variant axis (products can have one variant per value, e.g. size)"
                error={errors.isVariantAxis?.message}
                {...register('isVariantAxis')}
              />
              <CheckboxField
                label="Filterable (offered as a storefront filter)"
                {...register('isFilterable')}
              />
              <CheckboxField label="Shown on the product page" {...register('isVisibleOnPdp')} />
              <CheckboxField label="Active" {...register('active')} />
            </fieldset>
          </Card>
          {!readOnly && (
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : creating ? 'Create attribute' : 'Save changes'}
            </Button>
          )}
        </form>
        {attribute !== null && !deleted && <ValuesCard attribute={attribute} />}
      </div>
    </>
  );
}

/** The values of an attribute: a table, and one form to add a value or edit the chosen one. */
function ValuesCard({ attribute }: { attribute: Attribute }) {
  const queryClient = useQueryClient();
  const withReauth = useReauth();
  const [params] = useSearchParams();
  const canCreate = usePermission('attributes.create');
  const canUpdate = usePermission('attributes.update');
  const canDelete = usePermission('attributes.delete');
  const page = Math.max(1, Number(params.get('valuesPage')) || 1);
  const [editing, setEditing] = useState<AttributeValue | 'new' | null>(null);
  const [removing, setRemoving] = useState<AttributeValue | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const swatch = attribute.displayType === 'SWATCH';

  const query = { page, limit: 100 };
  const values = useQuery({
    queryKey: catalogKeys.attributes.values(attribute.id, query),
    queryFn: ({ signal }) => listAttributeValues(attribute.id, query, signal),
    placeholderData: keepPreviousData,
  });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: catalogKeys.attributes.all() });
  const hrefFor = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('valuesPage');
    else next.set('valuesPage', String(n));
    const text = next.toString();
    return text === '' ? `/attributes/${attribute.id}` : `/attributes/${attribute.id}?${text}`;
  };

  return (
    <Card
      title="Values"
      actions={
        canCreate && editing === null ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setNotice(null);
              setEditing('new');
            }}
          >
            Add value
          </Button>
        ) : undefined
      }
    >
      {notice !== null && (
        <FormAlert tone="success" className="mb-4">
          {notice}
        </FormAlert>
      )}
      {editing !== null && (
        <ValueForm
          key={editing === 'new' ? 'new' : editing.id}
          attribute={attribute}
          value={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null);
            setNotice(text);
            refresh();
          }}
        />
      )}
      {values.isPending ? (
        <Skeleton className="h-32" />
      ) : values.isError ? (
        <ErrorState error={values.error} onRetry={() => void values.refetch()} />
      ) : values.data.items.length === 0 ? (
        <p className="text-sm text-ink-600">No values yet.</p>
      ) : (
        <>
          <TableWrap label={`Values of ${attribute.name}`}>
            <thead>
              <tr>
                <th className={th}>Value</th>
                {swatch && <th className={th}>Colour</th>}
                <th className={th}>Order</th>
                <th className={th}>Status</th>
                {(canUpdate || canDelete) && <th className={th}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {values.data.items.map((v) => (
                <tr key={v.id}>
                  <td className={td}>
                    {v.value}
                    <div className="text-ink-600">{v.slug}</div>
                  </td>
                  {swatch && (
                    <td className={td}>
                      {v.hexColor !== null ? (
                        <span className="inline-flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="inline-block h-5 w-5 rounded-sm border border-line-200"
                            style={{ backgroundColor: v.hexColor }}
                          />
                          {v.hexColor}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  )}
                  <td className={td}>{v.sortOrder}</td>
                  <td className={td}>
                    <MasterStatusBadge status={v.status} />
                  </td>
                  {(canUpdate || canDelete) && (
                    <td className={td}>
                      <span className="flex flex-wrap gap-1">
                        {canUpdate && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Edit ${v.value}`}
                            onClick={() => {
                              setNotice(null);
                              setEditing(v);
                            }}
                          >
                            Edit
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Delete ${v.value}`}
                            onClick={() => setRemoving(v)}
                          >
                            Delete
                          </Button>
                        )}
                      </span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </TableWrap>
          <Pagination
            page={page}
            totalPages={values.data.meta?.totalPages ?? 1}
            hrefFor={hrefFor}
          />
        </>
      )}
      {removing !== null && (
        <ConfirmDialog
          title={`Delete the value ${removing.value}?`}
          consequences={[
            'A value used by products cannot be deleted; deactivate it instead.',
            'There is no restore for values. The change is kept in the audit log.',
          ]}
          confirmLabel="Delete value"
          danger
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await withReauth(() => deleteAttributeValue(attribute.id, removing.id));
            if (editing !== null && editing !== 'new' && editing.id === removing.id) {
              setEditing(null);
            }
            setNotice(`${removing.value} deleted.`);
            refresh();
          }}
        />
      )}
    </Card>
  );
}

const VALUE_FIELDS = ['value', 'slug', 'hexColor', 'swatchImageUrl', 'sortOrder'] as const;

function ValueForm({
  attribute,
  value,
  onCancel,
  onSaved,
}: {
  attribute: Attribute;
  value: AttributeValue | null;
  onCancel: () => void;
  onSaved: (text: string) => void;
}) {
  const withReauth = useReauth();
  const swatch = attribute.displayType === 'SWATCH';
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors, isSubmitting },
  } = useForm<AttributeValueValues>({
    resolver: zodResolver(attributeValueSchema),
    defaultValues: attributeValueValues(value),
  });
  const hex = useWatch({ control, name: 'hexColor' });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const body = attributeValueBody(values, swatch);
      if (value === null) {
        const created = await withReauth(() => createAttributeValue(attribute.id, body));
        onSaved(`${created.value} added.`);
      } else {
        const updated = await withReauth(() => updateAttributeValue(attribute.id, value.id, body));
        onSaved(`${updated.value} saved.`);
      }
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(applyApiError(error, setError, VALUE_FIELDS));
    }
  });

  const title = value === null ? 'New value' : `Edit ${value.value}`;
  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label={title}
      className="mb-6 space-y-4 border border-line-200 bg-stone-100/40 p-4"
    >
      <h3 className="text-base font-semibold">{title}</h3>
      <FormAlert problem={problem} />
      <div className="grid gap-4 md:grid-cols-2">
        <TextField
          label="Value"
          required
          maxLength={100}
          error={errors.value?.message}
          {...register('value')}
        />
        <TextField
          label="Slug"
          hint="Used in filter addresses. Empty: made from the value."
          error={errors.slug?.message}
          {...register('slug')}
        />
        {swatch && (
          <>
            <div>
              <TextField
                label="Colour"
                placeholder="#C9A227"
                hint="Hex colour, #RRGGBB."
                error={errors.hexColor?.message}
                trailing={
                  <input
                    type="color"
                    aria-label="Pick a colour"
                    value={/^#[0-9A-Fa-f]{6}$/.test(hex) ? hex : '#000000'}
                    onChange={(e) =>
                      setValue('hexColor', e.target.value.toUpperCase(), { shouldDirty: true })
                    }
                    className="absolute right-1 top-1 h-10 w-10 cursor-pointer border-0 bg-transparent"
                  />
                }
                {...register('hexColor')}
              />
            </div>
            <TextField
              label="Swatch image address"
              type="url"
              placeholder="https://"
              error={errors.swatchImageUrl?.message}
              {...register('swatchImageUrl')}
            />
          </>
        )}
        <TextField
          label="Sort order"
          inputMode="numeric"
          error={errors.sortOrder?.message}
          {...register('sortOrder')}
        />
      </div>
      <CheckboxField label="Active" {...register('active')} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="sm" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : value === null ? 'Add value' : 'Save value'}
        </Button>
        <Button variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
