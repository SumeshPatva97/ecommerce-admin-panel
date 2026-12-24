import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';

import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CheckboxField, SelectField, TextField } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { LargerScreenNotice } from '@/features/staff';
import {
  formatIstDate,
  formatPercent,
  getTaxSettings,
  gstSettingsSchema,
  INVOICE_TRIGGER_LABELS,
  INVOICE_TRIGGERS,
  listActiveRates,
  previewSchema,
  previewTax,
  SHIPPING_LABELS,
  SHIPPING_TREATMENTS,
  taxKeys,
  TaxTabs,
  toMoney,
  updateTaxSettings,
  type GstSettingsInput,
  type GstSettingsValues,
  type PreviewValues,
  type TaxPreview,
  type TaxRate,
  type TaxSettings,
  type TaxSettingsBody,
} from '@/features/tax';
import { STALE } from '@/lib/apiClient';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { formatINR } from '@/lib/money';
import { usePermission } from '@/lib/permissions';

/** `/tax/settings` — seller GST registration, pricing and invoice rules, and a tax preview. */
export function GstSettingsPage() {
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: taxKeys.settings(),
    queryFn: ({ signal }) => getTaxSettings(signal),
  });
  const rates = useQuery({
    queryKey: taxKeys.rateOptions(),
    queryFn: ({ signal }) => listActiveRates(signal),
    staleTime: STALE.list,
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const incomplete =
    settings.data !== undefined &&
    (settings.data.sellerGstin === null || settings.data.sellerStateCode === null);

  return (
    <>
      <PageHeader
        title="GST & tax"
        status={incomplete ? <Badge tone="warn">GST not set up</Badge> : undefined}
      />
      <TaxTabs />
      <LargerScreenNotice />
      {settings.isPending || rates.isPending ? (
        <Skeleton className="h-96" />
      ) : settings.isError ? (
        <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
      ) : rates.isError ? (
        <ErrorState error={rates.error} onRetry={() => void rates.refetch()} />
      ) : (
        <div className="space-y-6">
          {incomplete && (
            <FormAlert tone="info">
              Checkout and invoices need the seller GSTIN and state code. Add them below.
            </FormAlert>
          )}
          {notice !== null && <FormAlert tone="success">{notice}</FormAlert>}
          <GstSettingsForm
            key={version}
            settings={settings.data}
            rates={rates.data}
            onSaved={(saved) => {
              queryClient.setQueryData(taxKeys.settings(), saved);
              setVersion((n) => n + 1);
              setNotice('GST settings saved.');
            }}
          />
          <PreviewCard pricesIncludeTax={settings.data.pricesIncludeTax} />
        </div>
      )}
    </>
  );
}

function toFormValues(s: TaxSettings): GstSettingsInput {
  return {
    sellerLegalName: s.sellerLegalName ?? '',
    sellerGstin: s.sellerGstin ?? '',
    sellerStateCode: s.sellerStateCode ?? '',
    line1: s.sellerAddress?.line1 ?? '',
    line2: s.sellerAddress?.line2 ?? '',
    city: s.sellerAddress?.city ?? '',
    pincode: s.sellerAddress?.pincode ?? '',
    pricesIncludeTax: s.pricesIncludeTax,
    shippingTaxTreatment: s.shippingTaxTreatment,
    shippingFixedTaxRateId: s.shippingFixedTaxRateId ?? '',
    invoiceRoundOff: s.invoiceRoundOff,
    invoiceTrigger: s.invoiceTrigger,
    invoicePrefix: s.invoicePrefix,
    creditNotePrefix: s.creditNotePrefix,
  };
}

const ADDRESS_FIELDS = ['line1', 'line2', 'city', 'pincode'] as const;

function GstSettingsForm({
  settings,
  rates,
  onSaved,
}: {
  settings: TaxSettings;
  rates: TaxRate[];
  onSaved: (saved: TaxSettings) => void;
}) {
  const withReauth = useReauth();
  const canUpdate = usePermission('tax.update');
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<GstSettingsInput, unknown, GstSettingsValues>({
    resolver: zodResolver(gstSettingsSchema),
    defaultValues: toFormValues(settings),
  });
  const treatment = useWatch({ control, name: 'shippingTaxTreatment' });

  const rateOptions = rates.map((r) => ({
    id: r.id,
    label: `${r.name} (${formatPercent(r.ratePercent)})`,
  }));
  const savedRate = settings.shippingFixedTaxRateId;
  if (savedRate !== null && !rateOptions.some((o) => o.id === savedRate)) {
    rateOptions.unshift({ id: savedRate, label: 'Current rate (inactive)' });
  }

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const dirty = dirtyFields as Partial<Record<keyof GstSettingsInput, boolean>>;
    const orNull = (v: string) => (v === '' ? null : v);
    const body: TaxSettingsBody = {};
    if (dirty.sellerLegalName === true) body.sellerLegalName = orNull(values.sellerLegalName);
    if (dirty.sellerGstin === true) body.sellerGstin = orNull(values.sellerGstin);
    if (dirty.sellerStateCode === true) body.sellerStateCode = orNull(values.sellerStateCode);
    if (ADDRESS_FIELDS.some((f) => dirty[f] === true)) {
      const blank = ADDRESS_FIELDS.every((f) => values[f] === '');
      body.sellerAddress = blank
        ? null
        : {
            line1: values.line1,
            line2: orNull(values.line2),
            city: values.city,
            pincode: values.pincode,
          };
    }
    if (dirty.pricesIncludeTax === true) body.pricesIncludeTax = values.pricesIncludeTax;
    if (dirty.shippingTaxTreatment === true)
      body.shippingTaxTreatment = values.shippingTaxTreatment;
    if (dirty.shippingFixedTaxRateId === true || dirty.shippingTaxTreatment === true) {
      if (values.shippingTaxTreatment === 'FIXED_RATE' || dirty.shippingFixedTaxRateId === true) {
        body.shippingFixedTaxRateId = orNull(values.shippingFixedTaxRateId);
      }
    }
    if (dirty.invoiceRoundOff === true) body.invoiceRoundOff = values.invoiceRoundOff;
    if (dirty.invoiceTrigger === true) body.invoiceTrigger = values.invoiceTrigger;
    if (dirty.invoicePrefix === true) body.invoicePrefix = values.invoicePrefix;
    if (dirty.creditNotePrefix === true) body.creditNotePrefix = values.creditNotePrefix;
    if (Object.keys(body).length === 0) {
      setProblem({ message: 'Nothing has changed.', requestId: null });
      return;
    }
    try {
      onSaved(await withReauth(() => updateTaxSettings(body)));
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(
        applyApiError(
          error,
          setError,
          [
            'sellerLegalName',
            'sellerGstin',
            'sellerStateCode',
            'line1',
            'line2',
            'city',
            'pincode',
            'shippingTaxTreatment',
            'shippingFixedTaxRateId',
            'invoiceTrigger',
            'invoicePrefix',
            'creditNotePrefix',
          ],
          {
            'sellerAddress.line1': 'line1',
            'sellerAddress.line2': 'line2',
            'sellerAddress.city': 'city',
            'sellerAddress.pincode': 'pincode',
          },
        ),
      );
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <FormAlert problem={problem} />
      {!canUpdate && (
        <FormAlert tone="info">You can see GST settings but not change them.</FormAlert>
      )}
      <fieldset disabled={!canUpdate || isSubmitting} className="space-y-6">
        <legend className="sr-only">GST settings</legend>
        <Card title="Seller registration" className="max-w-3xl">
          <div className="space-y-4">
            <TextField
              label="Legal name"
              hint="As on the GST registration; printed on invoices."
              error={errors.sellerLegalName?.message}
              {...register('sellerLegalName')}
            />
            <div className="grid gap-4 md:grid-cols-2">
              <TextField
                label="GSTIN"
                maxLength={15}
                autoCapitalize="characters"
                hint="15 characters. Checkout is blocked until it is set."
                error={errors.sellerGstin?.message}
                {...register('sellerGstin')}
              />
              <TextField
                label="State code"
                inputMode="numeric"
                maxLength={2}
                hint="2-digit GST state code, e.g. 27 for Maharashtra."
                error={errors.sellerStateCode?.message}
                {...register('sellerStateCode')}
              />
            </div>
            <fieldset className="space-y-4">
              <legend className="mb-1 text-sm font-medium text-ink-900">Registered address</legend>
              <TextField
                label="Address line 1"
                error={errors.line1?.message}
                {...register('line1')}
              />
              <TextField
                label="Address line 2"
                error={errors.line2?.message}
                {...register('line2')}
              />
              <div className="grid gap-4 md:grid-cols-2">
                <TextField label="City" error={errors.city?.message} {...register('city')} />
                <TextField
                  label="Pincode"
                  inputMode="numeric"
                  maxLength={6}
                  error={errors.pincode?.message}
                  {...register('pincode')}
                />
              </div>
            </fieldset>
          </div>
        </Card>

        <Card title="Pricing and shipping" className="max-w-3xl">
          <div className="space-y-4">
            <CheckboxField
              label="Selling prices include GST"
              error={errors.pricesIncludeTax?.message}
              {...register('pricesIncludeTax')}
            />
            <SelectField
              label="Tax on shipping"
              required
              error={errors.shippingTaxTreatment?.message}
              {...register('shippingTaxTreatment')}
            >
              {SHIPPING_TREATMENTS.map((t) => (
                <option key={t} value={t}>
                  {SHIPPING_LABELS[t]}
                </option>
              ))}
            </SelectField>
            {treatment === 'FIXED_RATE' && (
              <SelectField
                label="Shipping tax rate"
                required
                error={errors.shippingFixedTaxRateId?.message}
                {...register('shippingFixedTaxRateId')}
              >
                <option value="">Choose a rate</option>
                {rateOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </SelectField>
            )}
            <p className="text-sm">
              <span className="text-ink-600">Rounding:</span> each line, half up
            </p>
          </div>
        </Card>

        <Card title="Invoices" className="max-w-3xl">
          <div className="space-y-4">
            <CheckboxField
              label="Round the invoice total to the nearest rupee"
              {...register('invoiceRoundOff')}
            />
            <SelectField
              label="Create the invoice"
              required
              error={errors.invoiceTrigger?.message}
              {...register('invoiceTrigger')}
            >
              {INVOICE_TRIGGERS.map((t) => (
                <option key={t} value={t}>
                  {INVOICE_TRIGGER_LABELS[t]}
                </option>
              ))}
            </SelectField>
            <div className="grid gap-4 md:grid-cols-2">
              <TextField
                label="Invoice number prefix"
                required
                maxLength={8}
                hint="2–8 letters, e.g. INV."
                error={errors.invoicePrefix?.message}
                {...register('invoicePrefix')}
              />
              <TextField
                label="Credit note prefix"
                required
                maxLength={8}
                hint="2–8 letters, e.g. CN."
                error={errors.creditNotePrefix?.message}
                {...register('creditNotePrefix')}
              />
            </div>
          </div>
        </Card>
      </fieldset>
      {canUpdate && (
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Save GST settings'}
        </Button>
      )}
    </form>
  );
}

const EMPTY_LINE = { hsnCode: '', ratePercent: '', netLineValue: '' };

/** "Preview tax": works out GST with the saved settings (POST /admin/tax/preview, no writes). */
function PreviewCard({ pricesIncludeTax }: { pricesIncludeTax: boolean }) {
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [result, setResult] = useState<TaxPreview | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PreviewValues>({
    resolver: zodResolver(previewSchema),
    defaultValues: { lines: [EMPTY_LINE], shippingCharge: '', destinationStateCode: '', at: '' },
  });
  const lines = useFieldArray({ control, name: 'lines' });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setResult(null);
    try {
      setResult(
        await previewTax({
          lines: values.lines.map((l) => ({
            hsnCode: l.hsnCode,
            ratePercent: Number(l.ratePercent).toFixed(2),
            netLineValue: toMoney(l.netLineValue),
          })),
          destinationStateCode: values.destinationStateCode,
          ...(values.shippingCharge !== ''
            ? { shippingCharge: toMoney(values.shippingCharge) }
            : {}),
          ...(values.at !== '' ? { at: values.at } : {}),
        }),
      );
    } catch (error) {
      const aliases: Record<
        string,
        `lines.${number}.${'hsnCode' | 'ratePercent' | 'netLineValue'}`
      > = {};
      values.lines.forEach((_line, i) => {
        aliases[`lines[${i}].hsnCode`] = `lines.${i}.hsnCode`;
        aliases[`lines[${i}].ratePercent`] = `lines.${i}.ratePercent`;
        aliases[`lines[${i}].netLineValue`] = `lines.${i}.netLineValue`;
      });
      setProblem(
        applyApiError(
          error,
          setError,
          ['shippingCharge', 'destinationStateCode', 'at', ...Object.values(aliases)],
          aliases,
        ),
      );
    }
  });

  return (
    <Card title="Preview tax" className="max-w-4xl">
      <p className="mb-4 text-sm text-ink-600">
        Check the setup on sample lines. Uses the saved settings; nothing is stored. Line values{' '}
        {pricesIncludeTax ? 'include' : 'exclude'} GST, as set above.
      </p>
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormAlert problem={problem} />
        {lines.fields.map((field, index) => (
          <fieldset
            key={field.id}
            className="grid items-start gap-3 md:grid-cols-[1fr_1fr_1fr_auto]"
          >
            <legend className="sr-only">Line {index + 1}</legend>
            <TextField
              label={`Line ${index + 1} HSN code`}
              required
              inputMode="numeric"
              error={errors.lines?.[index]?.hsnCode?.message}
              {...register(`lines.${index}.hsnCode`)}
            />
            <TextField
              label={`Line ${index + 1} rate (%)`}
              required
              inputMode="decimal"
              error={errors.lines?.[index]?.ratePercent?.message}
              {...register(`lines.${index}.ratePercent`)}
            />
            <TextField
              label={`Line ${index + 1} value (₹)`}
              required
              inputMode="decimal"
              error={errors.lines?.[index]?.netLineValue?.message}
              {...register(`lines.${index}.netLineValue`)}
            />
            {lines.fields.length > 1 && (
              <Button
                variant="ghost"
                size="sm"
                className="md:mt-7"
                aria-label={`Remove line ${index + 1}`}
                onClick={() => lines.remove(index)}
              >
                Remove
              </Button>
            )}
          </fieldset>
        ))}
        {lines.fields.length < 100 && (
          <Button variant="secondary" size="sm" onClick={() => lines.append(EMPTY_LINE)}>
            Add line
          </Button>
        )}
        <div className="grid gap-4 md:grid-cols-3">
          <TextField
            label="Ship to state code"
            required
            inputMode="numeric"
            maxLength={2}
            error={errors.destinationStateCode?.message}
            {...register('destinationStateCode')}
          />
          <TextField
            label="Shipping charge (₹)"
            inputMode="decimal"
            error={errors.shippingCharge?.message}
            {...register('shippingCharge')}
          />
          <TextField
            label="Date"
            type="date"
            hint="Defaults to today."
            error={errors.at?.message}
            {...register('at')}
          />
        </div>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Working…' : 'Preview tax'}
        </Button>
      </form>
      {result !== null && <PreviewResult result={result} />}
    </Card>
  );
}

/** Round-off can be negative ("-0.40"); `formatINR` takes plain amounts only. */
const signedINR = (value: string): string =>
  value.startsWith('-') ? `−${formatINR(value.slice(1))}` : formatINR(value);

const componentsText = (
  components: { component: string; amount: string; ratePercent?: string }[],
) =>
  components.length === 0
    ? '—'
    : components
        .map(
          (c) =>
            `${c.component}${c.ratePercent !== undefined ? ` ${formatPercent(c.ratePercent)}` : ''} ${formatINR(c.amount)}`,
        )
        .join(' + ');

function PreviewResult({ result }: { result: TaxPreview }) {
  const t = result.totals;
  return (
    <section aria-label="Preview result" className="mt-6 space-y-4" aria-live="polite">
      <p className="text-sm">
        {result.supplyType === 'INTRA_STATE' ? 'Within the state' : 'To another state'} · Place of
        supply: {result.placeOfSupply.stateName} ({result.placeOfSupply.stateCode}) · Rates on{' '}
        {formatIstDate(result.resolvedAt)}
      </p>
      <TableWrap label="Tax by line">
        <thead>
          <tr>
            <th className={th}>Line</th>
            <th className={th}>HSN</th>
            <th className={th}>Taxable value</th>
            <th className={th}>GST</th>
            <th className={th}>Total</th>
          </tr>
        </thead>
        <tbody>
          {result.lines.map((line, i) => (
            <tr key={line.lineId}>
              <td className={td}>{i + 1}</td>
              <td className={`${td} tabular-nums`}>{line.hsnCode ?? '—'}</td>
              <td className={td}>{formatINR(line.tax.taxableValue)}</td>
              <td className={td}>{componentsText(line.tax.components)}</td>
              <td className={td}>{formatINR(line.lineTotal)}</td>
            </tr>
          ))}
          {Number(result.shipping.netCharge) > 0 && (
            <tr>
              <td className={td}>Shipping</td>
              <td className={td}>—</td>
              <td className={td}>{formatINR(result.shipping.tax.taxableValue)}</td>
              <td className={td}>{componentsText(result.shipping.tax.components)}</td>
              <td className={td}>{formatINR(result.shipping.total)}</td>
            </tr>
          )}
        </tbody>
      </TableWrap>
      <dl className="grid max-w-sm grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="text-ink-600">Taxable value</dt>
        <dd className="text-right">{formatINR(t.taxableTotal)}</dd>
        {Number(t.cgstTotal) > 0 && (
          <>
            <dt className="text-ink-600">CGST</dt>
            <dd className="text-right">{formatINR(t.cgstTotal)}</dd>
          </>
        )}
        {Number(t.sgstTotal) > 0 && (
          <>
            <dt className="text-ink-600">SGST</dt>
            <dd className="text-right">{formatINR(t.sgstTotal)}</dd>
          </>
        )}
        {Number(t.utgstTotal) > 0 && (
          <>
            <dt className="text-ink-600">UTGST</dt>
            <dd className="text-right">{formatINR(t.utgstTotal)}</dd>
          </>
        )}
        {Number(t.igstTotal) > 0 && (
          <>
            <dt className="text-ink-600">IGST</dt>
            <dd className="text-right">{formatINR(t.igstTotal)}</dd>
          </>
        )}
        <dt className="text-ink-600">Total GST</dt>
        <dd className="text-right">{formatINR(t.taxTotal)}</dd>
        {Number(t.roundOff) !== 0 && (
          <>
            <dt className="text-ink-600">Round off</dt>
            <dd className="text-right">{signedINR(t.roundOff)}</dd>
          </>
        )}
        <dt className="font-semibold">Grand total</dt>
        <dd className="text-right font-semibold">{formatINR(t.grandTotal)}</dd>
      </dl>
    </section>
  );
}
