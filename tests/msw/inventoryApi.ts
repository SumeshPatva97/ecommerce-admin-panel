/**
 * A small in-memory API for inventory and barcodes. Shapes and rules follow ecommerce-api
 * `modules/inventory` (list, lookup, movements, transactions, threshold) and `modules/barcodes`
 * (image, preview, labels). `requireInventoryReauthOnce()` makes the next change answer 403
 * `REAUTH_REQUIRED` until `POST /admin/auth/reauth` succeeds with "right one".
 *
 * `renderInventory(path)` renders the inventory pages in a local route tree (the real one does
 * not list them yet) inside the application's own providers.
 */
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

import { AppProviders } from '@/app/App';
import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { NotFoundPage } from '@/routes/pages/ErrorPages';
import { BarcodesPage } from '@/routes/pages/inventory/BarcodesPage';
import { InventoryHistoryPage } from '@/routes/pages/inventory/InventoryHistoryPage';
import { InventoryListPage, LowStockPage } from '@/routes/pages/inventory/InventoryListPage';
import { StockMovementPage } from '@/routes/pages/inventory/StockMovementPage';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';
import { STAFF_ID } from './session';

export const IDS = {
  meera: 'a0000000-0000-4000-8000-000000000001',
  tara: 'a0000000-0000-4000-8000-000000000002',
  temple: 'a0000000-0000-4000-8000-000000000003',
  meeraM: 'b0000000-0000-4000-8000-000000000001',
  meeraS: 'b0000000-0000-4000-8000-000000000002',
  taraSlv: 'b0000000-0000-4000-8000-000000000003',
  templeStd: 'b0000000-0000-4000-8000-000000000004',
  earrings: 'c0000000-0000-4000-8000-000000000001',
  aurum: 'd0000000-0000-4000-8000-000000000001',
  otherStaff: 'e0000000-0000-4000-8000-000000000001',
};

const at = '2026-12-20T10:00:00.000Z';
const DEFAULT_THRESHOLD = 5;

export type VariantRow = {
  variantId: string;
  sku: string;
  barcode: string | null;
  productId: string;
  productName: string;
  variantName: string;
  status: string;
  onHand: number;
  reserved: number;
  lowStockThreshold: number | null;
  mrp: string;
};

type TxnRow = {
  id: string;
  variantId: string;
  type: string;
  onHandDelta: number;
  reservedDelta: number;
  onHandAfter: number;
  reservedAfter: number;
  reasonCode: string | null;
  note: string | null;
  reference: string | null;
  unitCost: string | null;
  movementGroupId: string | null;
  orderNumber: string | null;
  createdAt: string;
  createdBy: 'SYSTEM' | { id: string; name: string | null };
};

function seedVariants(): VariantRow[] {
  const v = (row: Partial<VariantRow> & Pick<VariantRow, 'variantId' | 'sku'>): VariantRow => ({
    barcode: row.sku,
    productId: IDS.meera,
    productName: 'Meera Kundan Jhumka',
    variantName: 'Gold / Medium',
    status: 'ACTIVE',
    onHand: 0,
    reserved: 0,
    lowStockThreshold: null,
    mrp: '1799.00',
    ...row,
  });
  return [
    v({ variantId: IDS.meeraM, sku: 'EAR-MEERA-GLD-M', onHand: 4, reserved: 2 }),
    v({
      variantId: IDS.meeraS,
      sku: 'EAR-MEERA-GLD-S',
      barcode: null,
      variantName: 'Gold / Small',
      onHand: 30,
      lowStockThreshold: 10,
    }),
    v({
      variantId: IDS.taraSlv,
      sku: 'RNG-TARA-SLV',
      productId: IDS.tara,
      productName: 'Tara Ring',
      variantName: 'Silver',
    }),
    v({
      variantId: IDS.templeStd,
      sku: 'NCK-TEMPLE',
      productId: IDS.temple,
      productName: 'Temple Necklace',
      variantName: 'Standard',
      onHand: 50,
      reserved: 5,
    }),
  ];
}

let reauthNeeded = false;
export function requireInventoryReauthOnce(): void {
  reauthNeeded = true;
}

const json = (data: unknown, status = 200, meta?: unknown) =>
  HttpResponse.json(envelope(data, meta), { status });
const fail = (
  status: number,
  code: string,
  message: string,
  details?: { field?: string; code: string; message: string }[],
) => HttpResponse.json(errorEnvelope(code, message, details), { status });

function block(v: VariantRow) {
  const available = v.onHand - v.reserved;
  const effectiveThreshold = v.lowStockThreshold ?? DEFAULT_THRESHOLD;
  return {
    onHand: v.onHand,
    reserved: v.reserved,
    available,
    lowStockThreshold: v.lowStockThreshold,
    effectiveThreshold,
    isLowStock: available <= effectiveThreshold,
  };
}

const listDto = (v: VariantRow) => ({
  variantId: v.variantId,
  sku: v.sku,
  barcode: v.barcode,
  productId: v.productId,
  productName: v.productName,
  variantName: v.variantName,
  status: v.status,
  ...block(v),
  updatedAt: at,
});

export const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>';

/** Registers the handlers with fresh data; returns the data so a test can look at it. */
export function inventoryApi() {
  reauthNeeded = false;
  const variants = seedVariants();
  const txns: TxnRow[] = [
    {
      id: 't-1',
      variantId: IDS.meeraM,
      type: 'STOCK_IN',
      onHandDelta: 6,
      reservedDelta: 0,
      onHandAfter: 6,
      reservedAfter: 0,
      reasonCode: 'PURCHASE',
      note: 'Diwali restock',
      reference: 'GRN-2611-014',
      unitCost: '510.00',
      movementGroupId: 'g-1',
      orderNumber: null,
      createdAt: '2026-12-18T09:00:00.000Z',
      createdBy: { id: IDS.otherStaff, name: 'Ravi Kulkarni' },
    },
    {
      id: 't-2',
      variantId: IDS.meeraM,
      type: 'RESERVATION',
      onHandDelta: 0,
      reservedDelta: 2,
      onHandAfter: 6,
      reservedAfter: 2,
      reasonCode: null,
      note: null,
      reference: null,
      unitCost: null,
      movementGroupId: null,
      orderNumber: 'ORD-261219-00042',
      createdAt: '2026-12-19T09:00:00.000Z',
      createdBy: 'SYSTEM',
    },
    {
      id: 't-3',
      variantId: IDS.meeraM,
      type: 'STOCK_OUT',
      onHandDelta: -2,
      reservedDelta: 0,
      onHandAfter: 4,
      reservedAfter: 2,
      reasonCode: 'DAMAGED',
      note: 'Broken hooks',
      reference: null,
      unitCost: null,
      movementGroupId: 'g-2',
      orderNumber: null,
      createdAt: '2026-12-20T09:00:00.000Z',
      createdBy: { id: STAFF_ID, name: 'Asha Rao' },
    },
  ];
  let counter = 100;

  const change = async (
    request: Request,
    run: (body: Record<string, unknown>) => Response | Promise<Response>,
  ) => {
    const body = ((await record(request)) ?? {}) as Record<string, unknown>;
    if (reauthNeeded) {
      return fail(403, 'REAUTH_REQUIRED', 'Please confirm your password to continue.');
    }
    return run(body);
  };

  const byCode = (code: string) => variants.find((v) => v.sku === code || v.barcode === code);

  server.use(
    http.post(`${API}/admin/auth/reauth`, async ({ request }) => {
      const body = (await record(request)) as { password?: string };
      if (body.password !== 'right one') {
        return fail(401, 'INVALID_CREDENTIALS', 'Password is incorrect.');
      }
      reauthNeeded = false;
      return json({ reauthenticated: true });
    }),

    // Lookups of the filters (products feature) ----------------------------------------------
    http.get(`${API}/admin/categories`, ({ request }) => {
      seen(request);
      return json([
        {
          id: IDS.earrings,
          parentId: null,
          name: 'Earrings',
          slug: 'earrings',
          depth: 1,
          status: 'ACTIVE',
          children: [],
        },
      ]);
    }),
    http.get(`${API}/admin/brands`, ({ request }) => {
      seen(request);
      return json([{ id: IDS.aurum, name: 'Aurum', slug: 'aurum', status: 'ACTIVE' }]);
    }),

    // Inventory ---------------------------------------------------------------------------------
    http.get(`${API}/admin/inventory`, ({ request }) => {
      const url = seen(request);
      const q = url.searchParams.get('q')?.toLowerCase();
      const stock = url.searchParams.get('stock');
      const sort = url.searchParams.get('sort') ?? 'sku';
      let rows = variants.map(listDto);
      if (q !== undefined) {
        rows = rows.filter(
          (r) =>
            r.productName.toLowerCase().includes(q) ||
            r.variantName.toLowerCase().includes(q) ||
            r.sku.toLowerCase().startsWith(q),
        );
      }
      if (url.searchParams.get('lowStock') === 'true') rows = rows.filter((r) => r.isLowStock);
      if (stock === 'out_of_stock') rows = rows.filter((r) => r.available <= 0);
      if (stock === 'in_stock') rows = rows.filter((r) => r.available > 0);
      if (stock === 'low_stock') rows = rows.filter((r) => r.available > 0 && r.isLowStock);
      rows.sort((a, b) => {
        if (sort === 'available') return a.available - b.available;
        if (sort === '-available') return b.available - a.available;
        if (sort === '-sku') return b.sku.localeCompare(a.sku);
        return a.sku.localeCompare(b.sku);
      });
      const page = Number(url.searchParams.get('page') ?? '1');
      const limit = Number(url.searchParams.get('limit') ?? '25');
      return json(
        rows.slice((page - 1) * limit, page * limit),
        200,
        pageMeta(page, limit, rows.length),
      );
    }),

    http.get(`${API}/admin/inventory/lookup`, ({ request }) => {
      const url = seen(request);
      const code = (url.searchParams.get('sku') ?? '').trim().toUpperCase();
      const v = byCode(code);
      if (v === undefined) return fail(404, 'NOT_FOUND', 'No variant matches this SKU or barcode.');
      return json({
        variantId: v.variantId,
        sku: v.sku,
        barcode: v.barcode,
        productId: v.productId,
        productName: v.productName,
        productStatus: 'ACTIVE',
        variantName: v.variantName,
        status: v.status,
        imageUrl: null,
        inventory: block(v),
        recentTransactions: txns
          .filter((t) => t.variantId === v.variantId)
          .slice(-5)
          .reverse()
          .map((t) => ({
            id: t.id,
            type: t.type,
            quantity: t.onHandDelta === 0 ? t.reservedDelta : t.onHandDelta,
            onHandAfter: t.onHandAfter,
            reservedAfter: t.reservedAfter,
            createdAt: t.createdAt,
          })),
      });
    }),

    http.post(`${API}/admin/inventory/movements`, async ({ request }) =>
      change(request, (body) => {
        if (request.headers.get('idempotency-key') === null) {
          return fail(400, 'BAD_REQUEST', 'Idempotency-Key header is required.');
        }
        const type = body.type as string;
        const items = (body.items ?? []) as {
          variantId?: string;
          sku?: string;
          quantity: number;
          unitCost?: string;
        }[];
        if ((type.startsWith('ADJUSTMENT_') || body.reasonCode === 'OTHER') && !body.note) {
          return fail(422, 'VALIDATION_ERROR', 'One or more fields are invalid.', [
            {
              field: 'note',
              code: 'custom',
              message: 'A note is required for adjustments and reason OTHER.',
            },
          ]);
        }
        const missing = items.flatMap((item, i) => {
          const v = variants.find((x) => x.variantId === item.variantId || x.sku === item.sku);
          return v === undefined
            ? [
                {
                  field: `items[${i}].${item.variantId === undefined ? 'sku' : 'variantId'}`,
                  code: 'NOT_FOUND',
                  message: 'Variant not found.',
                },
              ]
            : [];
        });
        if (missing.length > 0) {
          return fail(422, 'VALIDATION_ERROR', 'One or more fields are invalid.', missing);
        }
        const lines = items.map((item, index) => ({
          index,
          item,
          v: variants.find((x) => x.variantId === item.variantId || x.sku === item.sku)!,
        }));
        const decrease = type === 'STOCK_OUT' || type === 'ADJUSTMENT_DECREASE';
        if (decrease) {
          const short = lines.filter(
            ({ item, v }) => item.quantity > Math.max(0, v.onHand - v.reserved),
          );
          if (short.length > 0) {
            const messages = short.map(({ item, v, index }) => ({
              field: `items[${index}].quantity`,
              code: 'INSUFFICIENT_STOCK',
              message: `Cannot remove ${item.quantity} units of ${v.sku}: only ${Math.max(0, v.onHand - v.reserved)} are unreserved.`,
            }));
            return fail(409, 'INSUFFICIENT_STOCK', messages[0]!.message, messages);
          }
        }
        const groupId = `g-${++counter}`;
        const lowStock: { variantId: string; available: number; threshold: number }[] = [];
        const transactions = lines.map(({ item, v }) => {
          const before = v.onHand;
          const wasLow = block(v).isLowStock;
          v.onHand += decrease ? -item.quantity : item.quantity;
          const after = block(v);
          if (after.isLowStock && !wasLow) {
            lowStock.push({
              variantId: v.variantId,
              available: after.available,
              threshold: after.effectiveThreshold,
            });
          }
          const id = `t-${++counter}`;
          txns.push({
            id,
            variantId: v.variantId,
            type,
            onHandDelta: decrease ? -item.quantity : item.quantity,
            reservedDelta: 0,
            onHandAfter: v.onHand,
            reservedAfter: v.reserved,
            reasonCode: body.reasonCode as string,
            note: (body.note as string | undefined) ?? null,
            reference: (body.reference as string | undefined) ?? null,
            unitCost: item.unitCost ?? null,
            movementGroupId: groupId,
            orderNumber: null,
            createdAt: at,
            createdBy: { id: STAFF_ID, name: 'Asha Rao' },
          });
          return {
            id,
            variantId: v.variantId,
            sku: v.sku,
            quantity: item.quantity,
            onHandBefore: before,
            onHandAfter: v.onHand,
            reservedAfter: v.reserved,
            availableAfter: v.onHand - v.reserved,
          };
        });
        return json(
          {
            movementGroupId: groupId,
            type,
            reasonCode: body.reasonCode,
            reference: body.reference ?? null,
            transactions,
            lowStock,
            createdAt: at,
            createdBy: { id: STAFF_ID, name: 'Asha Rao' },
          },
          201,
        );
      }),
    ),

    http.get(`${API}/admin/inventory/:variantId/transactions`, ({ request, params }) => {
      const url = seen(request);
      const v = variants.find((x) => x.variantId === params.variantId);
      if (v === undefined) return fail(404, 'NOT_FOUND', 'Variant not found.');
      const types = url.searchParams.get('type')?.split(',');
      const actorId = url.searchParams.get('actorId');
      const rows = txns
        .filter((t) => t.variantId === v.variantId)
        .filter((t) => types === undefined || types.includes(t.type))
        .filter((t) => actorId === null || (t.createdBy !== 'SYSTEM' && t.createdBy.id === actorId))
        .slice()
        .reverse()
        .map((t) => ({
          ...t,
          quantity: t.onHandDelta === 0 ? t.reservedDelta : t.onHandDelta,
        }));
      const page = Number(url.searchParams.get('page') ?? '1');
      const limit = Number(url.searchParams.get('limit') ?? '25');
      return json(
        rows.slice((page - 1) * limit, page * limit),
        200,
        pageMeta(page, limit, rows.length),
      );
    }),

    http.patch(`${API}/admin/inventory/:variantId`, async ({ request, params }) =>
      change(request, (body) => {
        const v = variants.find((x) => x.variantId === params.variantId);
        if (v === undefined) return fail(404, 'NOT_FOUND', 'Variant not found.');
        v.lowStockThreshold = body.lowStockThreshold as number | null;
        return json({ variantId: v.variantId, sku: v.sku, ...block(v), updatedAt: at });
      }),
    ),

    // Barcodes ----------------------------------------------------------------------------------
    http.get(`${API}/admin/product-variants/:variantId/barcode`, ({ request, params }) => {
      seen(request);
      const v = variants.find((x) => x.variantId === params.variantId);
      if (v === undefined) return fail(404, 'NOT_FOUND', 'Variant not found.');
      return new HttpResponse(SVG, {
        headers: { 'Content-Type': 'image/svg+xml', 'X-Barcode-Value': v.barcode ?? v.sku },
      });
    }),

    http.post(`${API}/admin/barcodes/preview`, async ({ request }) => {
      const body = ((await record(request)) ?? {}) as LabelsRequest;
      const resolved = resolveLabels(body);
      if ('error' in resolved) return resolved.error;
      const layout = body.layout ?? 'THERMAL_50x25';
      return json({
        layout,
        labelSizeMm:
          layout === 'THERMAL_50x25' ? { width: 50, height: 25 } : { width: 38.1, height: 21.2 },
        totalLabels: resolved.labels.reduce((n, l) => n + l.copies, 0),
        labels: resolved.labels.map(({ v, copies }) => ({
          variantId: v.variantId,
          sku: v.sku,
          copies,
          encodedValue: v.barcode ?? v.sku,
          symbology: 'CODE128',
          lines: [v.productName, v.variantName, `MRP ₹${v.mrp} (incl. of all taxes)`],
          caption: body.fields?.sku === false ? null : v.sku,
          svg: SVG,
        })),
        warnings: resolved.labels
          .filter(({ v }) => v.barcode === null)
          .map(({ v }) => ({
            variantId: v.variantId,
            code: 'BARCODE_ASSIGNED_FROM_SKU',
            message:
              'No barcode on file; the SKU is encoded and saved as the barcode when printed.',
          })),
      });
    }),

    http.post(`${API}/admin/barcodes/labels`, async ({ request }) =>
      change(request, (raw) => {
        const body = raw as LabelsRequest;
        if (body.startPosition !== undefined && body.layout !== 'A4_SHEET_65') {
          return fail(422, 'VALIDATION_ERROR', 'One or more fields are invalid.', [
            {
              field: 'startPosition',
              code: 'custom',
              message: 'startPosition applies to A4 sheet layouts only.',
            },
          ]);
        }
        const resolved = resolveLabels(body);
        if ('error' in resolved) return resolved.error;
        for (const { v } of resolved.labels) v.barcode ??= v.sku;
        const total = resolved.labels.reduce((n, l) => n + l.copies, 0);
        return new HttpResponse('%PDF-1.7 labels', {
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="labels-20261224-1530.pdf"',
            'X-Total-Labels': String(total),
          },
        });
      }),
    ),
  );

  type LabelsRequest = {
    layout?: string;
    items?: (
      | { variantId: string; copies?: number }
      | {
          productId: string;
          allVariants: true;
          copiesEach?: number;
        }
    )[];
    fields?: Record<string, boolean>;
    startPosition?: number;
  };

  function resolveLabels(
    body: LabelsRequest,
  ): { labels: { v: VariantRow; copies: number }[] } | { error: Response } {
    const labels: { v: VariantRow; copies: number }[] = [];
    const details: { field: string; code: string; message: string }[] = [];
    (body.items ?? []).forEach((item, index) => {
      if ('variantId' in item) {
        const v = variants.find((x) => x.variantId === item.variantId);
        if (v === undefined) {
          details.push({
            field: `items[${index}].variantId`,
            code: 'NOT_FOUND',
            message: 'Variant not found.',
          });
        } else labels.push({ v, copies: item.copies ?? 1 });
        return;
      }
      const all = variants.filter((x) => x.productId === item.productId);
      for (const v of all) labels.push({ v, copies: item.copiesEach ?? 1 });
    });
    if (details.length > 0) {
      return { error: fail(422, 'VALIDATION_ERROR', 'One or more fields are invalid.', details) };
    }
    const total = labels.reduce((n, l) => n + l.copies, 0);
    if (total > 500) {
      return {
        error: fail(422, 'VALIDATION_ERROR', 'Too many labels in one request.', [
          {
            field: 'items',
            code: 'TOO_MANY_LABELS',
            message: 'At most 500 labels per request; split the job.',
          },
        ]),
      };
    }
    return { labels };
  }

  return { variants, txns };
}

// Rendering ---------------------------------------------------------------------------------------

const guarded = (perm: string, children: RouteObject[]): RouteObject => ({
  element: createElement(RequirePermission, { perm }),
  children,
});

const inventoryRoutes: RouteObject[] = [
  { path: 'login', element: createElement('h1', null, 'Sign in') },
  {
    Component: RequireStaffAuth,
    children: [
      guarded('inventory.view', [
        { path: 'inventory', Component: InventoryListPage },
        { path: 'inventory/low-stock', Component: LowStockPage },
        { path: 'inventory/:variantId/history', Component: InventoryHistoryPage },
      ]),
      guarded('inventory.create', [
        { path: 'inventory/movements/new', Component: StockMovementPage },
      ]),
      guarded('barcodes.view', [{ path: 'barcodes', Component: BarcodesPage }]),
      { path: '*', Component: NotFoundPage },
    ],
  },
];

export function renderInventory(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const router = createMemoryRouter(inventoryRoutes, { initialEntries: [path] });
  const view = render(
    createElement(AppProviders, {
      queryClient,
      children: createElement(RouterProvider, { router }),
    }),
  );
  const location = (): string => `${router.state.location.pathname}${router.state.location.search}`;
  return { ...view, router, location, user: userEvent.setup() };
}
