/**
 * A small in-memory API for system settings and GST & tax. Shapes follow ecommerce-api
 * `modules/settings` (settings.service.ts) and `modules/tax` (tax.mapper.ts, tax.settings.ts,
 * lib/tax/dto.ts). `requireReauthOnce()` makes the next change answer 403 `REAUTH_REQUIRED`
 * until `POST /admin/auth/reauth` succeeds with "right one".
 */
import type { Setting, SettingGroup } from '@/features/settings';
import type { HsnCode, TaxAssignment, TaxPreview, TaxRate, TaxSettings } from '@/features/tax';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';

const at = '2026-12-20T10:00:00.000Z';

let reauthNeeded = false;
export function requireReauthOnce(): void {
  reauthNeeded = true;
}

const json = (data: unknown, meta?: unknown, status = 200) =>
  HttpResponse.json(envelope(data, meta), { status });
const fail = (
  status: number,
  code: string,
  message: string,
  details?: { field?: string; code: string; message: string }[],
) => HttpResponse.json(errorEnvelope(code, message, details), { status });

/** Records the change and answers `REAUTH_REQUIRED` when a password check is due. */
async function change(
  request: Request,
  run: (body: Record<string, unknown>) => Response | Promise<Response>,
): Promise<Response> {
  const body = ((await record(request)) ?? {}) as Record<string, unknown>;
  if (reauthNeeded)
    return fail(403, 'REAUTH_REQUIRED', 'Please confirm your password to continue.');
  return run(body);
}

const reauthHandler = http.post(`${API}/admin/auth/reauth`, async ({ request }) => {
  const body = (await record(request)) as { password?: string };
  if (body.password !== 'right one') {
    return fail(401, 'INVALID_CREDENTIALS', 'Password is incorrect.');
  }
  reauthNeeded = false;
  return json({ reauthenticated: true });
});

// Settings --------------------------------------------------------------------------------------

const setting = (
  key: string,
  value: unknown,
  valueType: Setting['valueType'],
  isPublic = false,
  description: string | null = null,
): Setting => ({ key, value, valueType, isPublic, description, version: 1, updatedAt: at });

function seedSettings(): Setting[] {
  return [
    setting('store.name', 'Asha Jewels', 'STRING', true, 'Store display name (OQ-01)'),
    setting('store.support_email', 'help@example.com', 'STRING', true, 'Customer support email'),
    setting(
      'store.address',
      { line1: '1 MG Road', city: 'Pune' },
      'JSON',
      false,
      'Registered address',
    ),
    setting('checkout.cod_enabled', false, 'BOOLEAN', true, 'Cash on delivery enabled (OQ-06)'),
    setting('checkout.max_qty_per_line', 5, 'NUMBER', true, 'Max quantity per cart line (OQ-57)'),
    setting('checkout.cod_max_order_amount', '5000.00', 'STRING', true, 'Largest COD order'),
    setting('checkout.online_payment_enabled', true, 'BOOLEAN', true, 'Online payment offered'),
    setting('shipping.unserviceable_pincodes', ['793001', '79'], 'JSON', false, 'No delivery'),
    setting('shipping.cod_blocked_pincodes', [], 'JSON', false, 'No cash on delivery'),
    setting('reviews.moderation_mode', 'PRE', 'STRING', false, 'Review moderation mode (OQ-31)'),
    setting('notifications.provider_token', '***REDACTED***', 'STRING', false, null),
    setting('tax.prices_include_tax', true, 'BOOLEAN', true, 'Selling prices include GST'),
  ];
}

function grouped(rows: Setting[]): SettingGroup[] {
  const groups = new Map<string, Setting[]>();
  for (const row of [...rows].sort((a, b) => a.key.localeCompare(b.key))) {
    const group = row.key.split('.')[0]!;
    groups.set(group, [...(groups.get(group) ?? []), row]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([group, settings]) => ({ group, settings }));
}

/** Registers the settings handlers; returns helpers to look at or change the stored rows. */
export function settingsApi() {
  reauthNeeded = false;
  const rows = seedSettings();
  const find = (key: string) => rows.find((r) => r.key === key);
  server.use(
    reauthHandler,
    http.get(`${API}/admin/settings`, ({ request }) => {
      seen(request);
      return json(grouped(rows));
    }),
    http.patch(`${API}/admin/settings`, ({ request }) =>
      change(request, (body) => {
        const changes = body.changes as { key: string; value: unknown; version: number }[];
        const invalid = changes.flatMap((ch, i) =>
          ch.key === 'store.name' && ch.value === 'Taken'
            ? [{ field: `changes[${i}].value`, code: 'INVALID', message: 'That name is reserved.' }]
            : [],
        );
        if (invalid.length > 0) {
          return fail(422, 'VALIDATION_ERROR', 'Some fields are invalid.', invalid);
        }
        const stale = changes.flatMap((ch, i) =>
          find(ch.key)?.version !== ch.version
            ? [
                {
                  field: `changes[${i}].version`,
                  code: 'VERSION_MISMATCH',
                  message: 'Stale version.',
                },
              ]
            : [],
        );
        if (stale.length > 0) {
          return fail(
            409,
            'CONFLICT',
            'Settings were changed by someone else. Reload and retry.',
            stale,
          );
        }
        const updated = changes.map((ch) => {
          const row = find(ch.key)!;
          Object.assign(row, { value: ch.value, version: row.version + 1, updatedAt: at });
          return { ...row };
        });
        return json({ updated });
      }),
    ),
  );
  return {
    rows,
    /** Someone else saves a key in the meantime. */
    changeElsewhere(key: string, value: unknown) {
      const row = find(key)!;
      Object.assign(row, { value, version: row.version + 1 });
    },
  };
}

// Tax -------------------------------------------------------------------------------------------

export const RATE_IDS = {
  gst3: '55555555-0000-4000-8000-000000000003',
  gst5: '55555555-0000-4000-8000-000000000005',
  gst12: '55555555-0000-4000-8000-000000000012',
};
export const HSN_ID = '66666666-0000-4000-8000-000000000001';
export const CATEGORY_ID = '77777777-0000-4000-8000-000000000001';
export const PRODUCT_ID = '88888888-0000-4000-8000-000000000001';
export const ASSIGNMENT_IDS = {
  current: '99999999-0000-4000-8000-000000000001',
  scheduled: '99999999-0000-4000-8000-000000000002',
};

const half = (rate: string) => (Number(rate) / 2).toFixed(2);
function rate(id: string, name: string, ratePercent: string, isActive = true): TaxRate {
  return {
    id,
    name,
    ratePercent,
    components: {
      cgst: half(ratePercent),
      sgst: half(ratePercent),
      utgst: half(ratePercent),
      igst: ratePercent,
    },
    status: isActive ? 'ACTIVE' : 'INACTIVE',
    isActive,
    createdAt: at,
    updatedAt: at,
  };
}

const taxDefaults = (): TaxSettings => ({
  sellerGstin: null,
  sellerStateCode: null,
  sellerLegalName: null,
  sellerAddress: null,
  pricesIncludeTax: true,
  shippingTaxTreatment: 'PROPORTIONAL',
  shippingFixedTaxRateId: null,
  roundingMode: 'PER_LINE_HALF_UP',
  invoiceRoundOff: true,
  invoiceTrigger: 'ON_SHIPPED',
  invoicePrefix: 'INV',
  creditNotePrefix: 'CN',
});

export const previewAnswer: TaxPreview = {
  computedAt: at,
  supplyType: 'INTRA_STATE',
  pricesIncludeTax: true,
  lines: [
    {
      lineId: 'lines[0]',
      hsnCode: '7113',
      netLineValue: '1030.00',
      tax: {
        ratePercent: '3.00',
        taxableValue: '1000.00',
        components: [
          { component: 'CGST', ratePercent: '1.50', amount: '15.00' },
          { component: 'SGST', ratePercent: '1.50', amount: '15.00' },
        ],
        taxAmount: '30.00',
      },
      lineTotal: '1030.00',
      variantId: null,
      sku: null,
      source: 'MANUAL',
      taxRateId: null,
    },
  ],
  shipping: {
    treatment: 'PROPORTIONAL',
    netCharge: '0.00',
    tax: { treatment: 'PROPORTIONAL', taxableValue: '0.00', components: [], taxAmount: '0.00' },
    total: '0.00',
  },
  totals: {
    taxableTotal: '1000.00',
    cgstTotal: '15.00',
    sgstTotal: '15.00',
    utgstTotal: '0.00',
    igstTotal: '0.00',
    taxTotal: '30.00',
    totalBeforeRoundOff: '1030.00',
    roundOff: '0.00',
    grandTotal: '1030.00',
  },
  resolvedAt: '2026-12-24',
  placeOfSupply: { stateCode: '27', stateName: 'Maharashtra' },
  seller: { stateCode: '27', gstin: '27AAAAA0000A1Z5' },
};

/** A GSTIN the mock API refuses (wrong check character), to show a field error from the API. */
export const BAD_CHECKSUM_GSTIN = '27AAAAA0000A1Z0';

/** Registers the tax handlers with fresh data; returns the data so a test can look at it. */
export function taxApi(settings: Partial<TaxSettings> = {}) {
  reauthNeeded = false;
  const rates = [
    rate(RATE_IDS.gst3, 'GST 3%', '3.00'),
    rate(RATE_IDS.gst5, 'GST 5%', '5.00'),
    rate(RATE_IDS.gst12, 'GST 12%', '12.00', false),
  ];
  const hsnCodes: HsnCode[] = [
    {
      id: HSN_ID,
      hsnCode: '7117',
      description: 'Imitation jewellery',
      defaultTaxRateId: RATE_IDS.gst3,
      defaultTaxRate: { id: RATE_IDS.gst3, name: 'GST 3%', ratePercent: '3.00' },
      createdAt: at,
      updatedAt: at,
    },
  ];
  const rateRef = (id: string) => {
    const r = rates.find((x) => x.id === id)!;
    return { id: r.id, name: r.name, ratePercent: r.ratePercent, status: r.status };
  };
  const assignments: TaxAssignment[] = [
    {
      id: ASSIGNMENT_IDS.current,
      targetType: 'CATEGORY',
      targetId: CATEGORY_ID,
      targetName: 'Necklaces',
      taxRate: rateRef(RATE_IDS.gst3),
      hsnCodeId: HSN_ID,
      hsnCode: '7117',
      effectiveFrom: '2026-04-01',
      effectiveTo: null,
      isCurrentlyEffective: true,
      createdAt: at,
      updatedAt: at,
    },
    {
      id: ASSIGNMENT_IDS.scheduled,
      targetType: 'PRODUCT',
      targetId: PRODUCT_ID,
      targetName: 'Kundan choker',
      taxRate: rateRef(RATE_IDS.gst5),
      hsnCodeId: HSN_ID,
      hsnCode: '7117',
      effectiveFrom: '2099-01-01',
      effectiveTo: null,
      isCurrentlyEffective: false,
      createdAt: at,
      updatedAt: at,
    },
  ];
  const stored: TaxSettings = { ...taxDefaults(), ...settings };
  let nextId = 1;
  const newId = (prefix: string) =>
    `${prefix}-0000-4000-8000-${String(nextId++).padStart(12, '0')}`;

  const page = <T>(url: URL, items: T[]) => {
    const p = Number(url.searchParams.get('page') ?? 1);
    const limit = Number(url.searchParams.get('limit') ?? 25);
    return json(items.slice((p - 1) * limit, p * limit), pageMeta(p, limit, items.length));
  };
  const notFound = () => fail(404, 'NOT_FOUND', 'Not found.');

  server.use(
    reauthHandler,
    // Rates
    http.get(`${API}/admin/tax/rates`, ({ request }) => {
      const url = seen(request);
      const q = url.searchParams.get('q')?.toLowerCase();
      const status = url.searchParams.get('status');
      return page(
        url,
        rates.filter(
          (r) =>
            (q === undefined || r.name.toLowerCase().includes(q)) &&
            (status === null || r.status === status),
        ),
      );
    }),
    http.post(`${API}/admin/tax/rates`, ({ request }) =>
      change(request, (body) => {
        if (rates.some((r) => r.name === body.name)) {
          return fail(409, 'DUPLICATE_RESOURCE', 'A tax rate with this name already exists.', [
            { field: 'name', code: 'DUPLICATE', message: 'Must be unique.' },
          ]);
        }
        const created = rate(
          newId('aaaaaaaa'),
          String(body.name),
          Number(body.ratePercent).toFixed(2),
          body.status !== 'INACTIVE',
        );
        rates.push(created);
        return json(created, undefined, 201);
      }),
    ),
    http.patch(`${API}/admin/tax/rates/:id`, ({ request, params }) =>
      change(request, (body) => {
        const found = rates.find((r) => r.id === params.id);
        if (found === undefined) return notFound();
        if (body.ratePercent !== undefined && found.id === RATE_IDS.gst3) {
          return fail(
            409,
            'CONFLICT',
            'This rate is in use; create a new rate and a new effective-dated assignment instead.',
            [
              {
                code: 'IN_USE',
                message:
                  'This rate is in use; create a new rate and a new effective-dated assignment instead.',
              },
            ],
          );
        }
        if (typeof body.name === 'string') found.name = body.name;
        if (typeof body.status === 'string') {
          found.status = body.status as TaxRate['status'];
          found.isActive = body.status === 'ACTIVE';
        }
        return json(found);
      }),
    ),
    http.delete(`${API}/admin/tax/rates/:id`, ({ request, params }) =>
      change(request, () => {
        const index = rates.findIndex((r) => r.id === params.id);
        if (index === -1) return notFound();
        const used =
          hsnCodes.some((h) => h.defaultTaxRateId === params.id) ||
          assignments.some((a) => a.taxRate.id === params.id);
        if (used) {
          return fail(409, 'CONFLICT', 'This rate is in use and cannot be deleted.', [
            { code: 'IN_USE', message: 'This rate is in use and cannot be deleted.' },
          ]);
        }
        rates.splice(index, 1);
        return json({ id: params.id, deleted: true });
      }),
    ),

    // HSN codes
    http.get(`${API}/admin/tax/hsn-codes`, ({ request }) => {
      const url = seen(request);
      const q = url.searchParams.get('q');
      return page(
        url,
        hsnCodes.filter(
          (h) => q === null || h.hsnCode.startsWith(q) || (h.description ?? '').includes(q),
        ),
      );
    }),
    http.post(`${API}/admin/tax/hsn-codes`, ({ request }) =>
      change(request, (body) => {
        if (hsnCodes.some((h) => h.hsnCode === body.hsnCode)) {
          return fail(409, 'DUPLICATE_RESOURCE', 'This HSN code already exists.', [
            { field: 'hsnCode', code: 'DUPLICATE', message: 'Must be unique.' },
          ]);
        }
        const rateId = (body.defaultTaxRateId as string | undefined) ?? null;
        const created: HsnCode = {
          id: newId('bbbbbbbb'),
          hsnCode: String(body.hsnCode),
          description: (body.description as string | undefined) ?? null,
          defaultTaxRateId: rateId,
          defaultTaxRate: rateId === null ? null : rateRef(rateId),
          createdAt: at,
          updatedAt: at,
        };
        hsnCodes.push(created);
        return json(created, undefined, 201);
      }),
    ),
    http.patch(`${API}/admin/tax/hsn-codes/:id`, ({ request, params }) =>
      change(request, (body) => {
        const found = hsnCodes.find((h) => h.id === params.id);
        if (found === undefined) return notFound();
        if ('description' in body) found.description = body.description as string | null;
        if ('defaultTaxRateId' in body) {
          const id = body.defaultTaxRateId as string | null;
          found.defaultTaxRateId = id;
          found.defaultTaxRate = id === null ? null : rateRef(id);
        }
        return json(found);
      }),
    ),
    http.delete(`${API}/admin/tax/hsn-codes/:id`, ({ request, params }) =>
      change(request, () => {
        if (assignments.some((a) => a.hsnCodeId === params.id)) {
          return fail(409, 'CONFLICT', 'This HSN code is in use and cannot be deleted.', [
            { code: 'IN_USE', message: 'This HSN code is in use and cannot be deleted.' },
          ]);
        }
        return json({ id: params.id, deleted: true });
      }),
    ),

    // Assignments
    http.get(`${API}/admin/tax/assignments`, ({ request }) => {
      const url = seen(request);
      const type = url.searchParams.get('targetType');
      const rateId = url.searchParams.get('taxRateId');
      return page(
        url,
        assignments.filter(
          (a) =>
            (type === null || a.targetType === type) &&
            (rateId === null || a.taxRate.id === rateId),
        ),
      );
    }),
    http.post(`${API}/admin/tax/assignments`, ({ request }) =>
      change(request, (body) => {
        const hsn = hsnCodes.find((h) => h.id === body.hsnCodeId);
        const created: TaxAssignment = {
          id: newId('cccccccc'),
          targetType: body.targetType as TaxAssignment['targetType'],
          targetId: String(body.targetId),
          targetName: body.targetId === CATEGORY_ID ? 'Necklaces' : 'Kundan choker',
          taxRate: rateRef(String(body.taxRateId)),
          hsnCodeId: hsn?.id ?? null,
          hsnCode: hsn?.hsnCode ?? null,
          effectiveFrom: String(body.effectiveFrom),
          effectiveTo: (body.effectiveTo as string | undefined) ?? null,
          isCurrentlyEffective: false,
          createdAt: at,
          updatedAt: at,
        };
        if (created.targetId === CATEGORY_ID) {
          return fail(409, 'CONFLICT', 'The effective dates overlap an existing assignment.', [
            {
              field: 'effectiveFrom',
              code: 'OVERLAPPING_ASSIGNMENT',
              message: 'Another assignment for this target covers these dates.',
            },
          ]);
        }
        assignments.push(created);
        return json(created, undefined, 201);
      }),
    ),
    http.patch(`${API}/admin/tax/assignments/:id`, ({ request, params }) =>
      change(request, (body) => {
        const found = assignments.find((a) => a.id === params.id);
        if (found === undefined) return notFound();
        if ('effectiveTo' in body) found.effectiveTo = body.effectiveTo as string | null;
        return json(found);
      }),
    ),
    http.delete(`${API}/admin/tax/assignments/:id`, ({ request, params }) =>
      change(request, () => {
        const index = assignments.findIndex((a) => a.id === params.id);
        if (index === -1) return notFound();
        assignments.splice(index, 1);
        return json({ id: params.id, deleted: true });
      }),
    ),
    http.get(`${API}/admin/categories`, ({ request }) => {
      seen(request);
      return json([{ id: CATEGORY_ID, name: 'Necklaces' }], pageMeta(1, 20, 1));
    }),
    http.get(`${API}/admin/products`, ({ request }) => {
      const url = seen(request);
      const q = url.searchParams.get('q');
      const items = [{ id: PRODUCT_ID, name: 'Kundan choker' }].filter(
        (p) => q === null || p.name.toLowerCase().includes(q.toLowerCase()),
      );
      return json(items, pageMeta(1, 20, items.length));
    }),

    // Settings and preview
    http.get(`${API}/admin/tax/settings`, ({ request }) => {
      seen(request);
      return json(stored);
    }),
    http.patch(`${API}/admin/tax/settings`, ({ request }) =>
      change(request, (body) => {
        if (body.sellerGstin === BAD_CHECKSUM_GSTIN) {
          return fail(422, 'VALIDATION_ERROR', 'Some fields are invalid.', [
            { field: 'sellerGstin', code: 'INVALID', message: 'Enter a valid 15-character GSTIN.' },
          ]);
        }
        Object.assign(stored, body);
        return json(stored);
      }),
    ),
    http.post(`${API}/admin/tax/preview`, async ({ request }) => {
      const body = (await record(request)) as { destinationStateCode?: string };
      if (stored.sellerStateCode === null) {
        return fail(422, 'VALIDATION_ERROR', 'Some fields are invalid.', [
          {
            field: 'sellerStateCode',
            code: 'TAX_SETTINGS_INCOMPLETE',
            message: 'Configure the seller state code in tax settings first.',
          },
        ]);
      }
      if (body.destinationStateCode === '99') {
        return fail(422, 'VALIDATION_ERROR', 'Some fields are invalid.', [
          { field: 'destinationStateCode', code: 'INVALID', message: 'Unknown state code.' },
        ]);
      }
      return json(previewAnswer);
    }),
  );
  return { rates, hsnCodes, assignments, settings: stored };
}
