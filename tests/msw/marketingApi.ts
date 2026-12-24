/**
 * A small in-memory API for coupons and promotions plus the lookups their pickers use
 * (category tree, brands, collections, product search and product names). Shapes and rules
 * follow ecommerce-api `modules/coupons` and `modules/promotions`.
 * `requireMarketingReauthOnce()` makes the next change answer 403 `REAUTH_REQUIRED` until
 * `POST /admin/auth/reauth` succeeds with "right one".
 *
 * `renderMarketing(path)` renders the marketing pages in a local route tree (the real one does
 * not list them yet) inside the application's own providers.
 */
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

import { AppProviders } from '@/app/App';
import type {
  Applicability,
  Coupon,
  CouponUsage,
  Promotion,
  PromotionStatus,
} from '@/features/marketing';
import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { NotFoundPage } from '@/routes/pages/ErrorPages';
import { CouponEditPage, CouponListPage } from '@/routes/pages/marketing/CouponsPages';
import { PromotionEditPage, PromotionListPage } from '@/routes/pages/marketing/PromotionsPages';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';

export const MK = {
  festive: '71000000-0000-4000-8000-000000000001',
  welcome: '71000000-0000-4000-8000-000000000002',
  oldSale: '71000000-0000-4000-8000-000000000003',
  ghost: '71000000-0000-4000-8000-000000000004',
  diwali: '72000000-0000-4000-8000-000000000001',
  monsoon: '72000000-0000-4000-8000-000000000002',
  draft: '72000000-0000-4000-8000-000000000003',
  summer: '72000000-0000-4000-8000-000000000004',
  earrings: '73000000-0000-4000-8000-000000000001',
  jhumkas: '73000000-0000-4000-8000-000000000002',
  necklaces: '73000000-0000-4000-8000-000000000003',
  aurum: '74000000-0000-4000-8000-000000000001',
  kalaa: '74000000-0000-4000-8000-000000000002',
  bridalEdit: '75000000-0000-4000-8000-000000000001',
  kundan: '76000000-0000-4000-8000-000000000001',
  pearl: '76000000-0000-4000-8000-000000000002',
  order1: '77000000-0000-4000-8000-000000000001',
  order2: '77000000-0000-4000-8000-000000000002',
  customer1: '78000000-0000-4000-8000-000000000001',
  customer2: '78000000-0000-4000-8000-000000000002',
};

const at = '2026-11-01T04:30:00.000Z';

const noTargets = (): Applicability => ({
  includeProductIds: [],
  includeCategoryIds: [],
  includeBrandIds: [],
  includeCollectionIds: [],
  excludeProductIds: [],
  excludeCategoryIds: [],
  excludeBrandIds: [],
  excludeCollectionIds: [],
});

type CouponRow = Omit<Coupon, 'validity' | 'remaining'>;

const coupon = (id: string, code: string, extra: Partial<CouponRow> = {}): CouponRow => ({
  id,
  code,
  description: null,
  discountType: 'FIXED_AMOUNT',
  discountValue: '500.00',
  maxDiscountAmount: null,
  minOrderValue: null,
  startsAt: '2026-11-14T18:30:00.000Z',
  expiresAt: '2030-11-30T18:29:00.000Z',
  usageLimitEnabled: false,
  usageLimit: null,
  perCustomerLimit: null,
  usedCount: 0,
  firstOrderOnly: false,
  isCombinableWithPromotions: false,
  isPublic: false,
  status: 'ACTIVE',
  applicability: noTargets(),
  createdAt: at,
  updatedAt: at,
  ...extra,
});

const usageRow = (
  id: string,
  extra: Partial<CouponUsage> & { couponId: string },
): CouponUsage & { couponId: string } => ({
  id,
  orderId: MK.order1,
  orderNumber: 'ORD-2026-000101',
  customer: { id: MK.customer1, name: 'Meera Iyer', email: 'meera@example.com' },
  status: 'REDEEMED',
  discountAmount: '500.00',
  reservedAt: '2026-11-20T06:00:00.000Z',
  redeemedAt: '2026-11-20T06:05:00.000Z',
  releasedAt: null,
  ...extra,
});

type PromotionRow = Omit<Promotion, 'status' | 'label'>;

const promotion = (id: string, name: string, extra: Partial<PromotionRow> = {}): PromotionRow => ({
  id,
  name,
  scope: 'CATEGORY',
  targetIds: [MK.earrings],
  includeDescendants: true,
  discountType: 'PERCENTAGE',
  discountValue: '10.00',
  maxDiscountAmount: null,
  startsAt: '2026-11-01T00:00:00.000Z',
  endsAt: '2030-12-31T18:29:00.000Z',
  storedStatus: 'ACTIVE',
  priority: 50,
  createdAt: at,
  updatedAt: at,
  ...extra,
});

let reauthNeeded = false;
export function requireMarketingReauthOnce(): void {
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
const invalid = (field: string, message: string) =>
  fail(422, 'VALIDATION_ERROR', message, [{ field, code: 'INVALID', message }]);

const MASK = (email: string) => `${email.slice(0, 1)}***@${email.split('@')[1] ?? ''}`;

/** Registers the handlers with fresh data; returns the data so a test can change it. */
export function marketingApi({ canSeePii = true }: { canSeePii?: boolean } = {}) {
  reauthNeeded = false;
  const coupons: CouponRow[] = [
    coupon(MK.festive, 'FESTIVE500', {
      description: '₹500 off on orders above ₹4,999',
      minOrderValue: '4999.00',
      usageLimitEnabled: true,
      usageLimit: 1000,
      usedCount: 37,
      perCustomerLimit: 1,
      applicability: {
        ...noTargets(),
        includeCategoryIds: [MK.earrings],
        excludeProductIds: [MK.kundan],
      },
    }),
    coupon(MK.welcome, 'WELCOME10', {
      discountType: 'PERCENTAGE',
      discountValue: '10.00',
      maxDiscountAmount: '200.00',
      status: 'INACTIVE',
      isPublic: true,
    }),
    coupon(MK.oldSale, 'OLDSALE', {
      startsAt: '2025-12-01T00:00:00.000Z',
      expiresAt: '2026-01-01T00:00:00.000Z',
    }),
    // used_count 0 but a usage row exists: the API still refuses the delete (`isUsed`).
    coupon(MK.ghost, 'GHOST', { description: 'Reserved once, never counted' }),
  ];
  const usage = [
    usageRow('79000000-0000-4000-8000-000000000001', { couponId: MK.festive }),
    usageRow('79000000-0000-4000-8000-000000000002', {
      couponId: MK.festive,
      orderId: MK.order2,
      orderNumber: 'ORD-2026-000102',
      customer: { id: MK.customer2, name: '', email: 'ravi@example.com' },
      status: 'RELEASED',
      redeemedAt: null,
      releasedAt: '2026-11-21T07:00:00.000Z',
    }),
    usageRow('79000000-0000-4000-8000-000000000003', {
      couponId: MK.ghost,
      status: 'RELEASED',
      redeemedAt: null,
      releasedAt: '2026-11-22T07:00:00.000Z',
    }),
  ];
  const promotions: PromotionRow[] = [
    promotion(MK.diwali, 'Diwali earrings sale', { priority: 10 }),
    promotion(MK.monsoon, 'Monsoon brand week', {
      scope: 'BRAND',
      targetIds: [MK.aurum, MK.kalaa],
      includeDescendants: null,
      discountType: 'FIXED_AMOUNT',
      discountValue: '150.00',
      storedStatus: 'PAUSED',
    }),
    promotion(MK.draft, 'Spring preview', {
      scope: 'PRODUCT',
      targetIds: [MK.pearl],
      includeDescendants: null,
      startsAt: '2030-01-01T00:00:00.000Z',
      endsAt: '2030-02-01T00:00:00.000Z',
      storedStatus: 'DRAFT',
    }),
    promotion(MK.summer, 'Summer sale 2026', {
      startsAt: '2026-05-01T00:00:00.000Z',
      endsAt: '2026-06-01T00:00:00.000Z',
      storedStatus: 'EXPIRED',
    }),
  ];
  const appliedToOrders = new Set([MK.diwali, MK.summer]);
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

  // Coupons --------------------------------------------------------------------------------------
  const validity = (c: CouponRow): Coupon['validity'] => {
    const now = Date.now();
    if (c.status !== 'ACTIVE') return 'INACTIVE';
    if (c.expiresAt !== null && Date.parse(c.expiresAt) <= now) return 'EXPIRED';
    if (c.startsAt !== null && Date.parse(c.startsAt) > now) return 'SCHEDULED';
    return 'ACTIVE';
  };
  const couponDto = (c: CouponRow): Coupon => ({
    ...c,
    validity: validity(c),
    remaining:
      c.usageLimitEnabled && c.usageLimit !== null ? Math.max(0, c.usageLimit - c.usedCount) : null,
  });
  const findCoupon = (id: unknown) => coupons.find((c) => c.id === id);
  const iso = (value: unknown) => new Date(String(value)).toISOString();

  // Promotions -----------------------------------------------------------------------------------
  const effective = (p: PromotionRow): PromotionStatus => {
    if (p.storedStatus !== 'SCHEDULED' && p.storedStatus !== 'ACTIVE') return p.storedStatus;
    const now = Date.now();
    if (p.endsAt !== null && now >= Date.parse(p.endsAt)) return 'EXPIRED';
    if (p.startsAt !== null && now < Date.parse(p.startsAt)) return 'SCHEDULED';
    return 'ACTIVE';
  };
  const schedule = (p: PromotionRow): PromotionStatus =>
    effective({ ...p, storedStatus: 'SCHEDULED' });
  const promotionDto = (p: PromotionRow): Promotion => ({
    ...p,
    label: p.name,
    status: effective(p),
  });
  const findPromotion = (id: unknown) => promotions.find((p) => p.id === id);
  const ended = (p: PromotionRow) =>
    p.storedStatus === 'EXPIRED' ||
    (p.storedStatus !== 'DRAFT' && p.endsAt !== null && Date.now() >= Date.parse(p.endsAt));

  server.use(
    http.post(`${API}/admin/auth/reauth`, async ({ request }) => {
      const body = (await record(request)) as { password?: string };
      if (body.password !== 'right one') {
        return fail(401, 'INVALID_CREDENTIALS', 'Password is incorrect.');
      }
      reauthNeeded = false;
      return json({ reauthenticated: true });
    }),

    http.get(`${API}/admin/coupons`, ({ request }) => {
      const url = seen(request);
      const q = url.searchParams.get('q');
      const status = url.searchParams.get('status');
      const wanted = url.searchParams.get('validity');
      const type = url.searchParams.get('discountType');
      const page = Number(url.searchParams.get('page') ?? 1);
      const limit = Number(url.searchParams.get('limit') ?? 25);
      const rows = coupons
        .filter((c) => q === null || c.code.includes(q.toUpperCase()))
        .filter((c) => status === null || c.status === status)
        .filter((c) => type === null || c.discountType === type)
        .filter((c) => wanted === null || validity(c) === wanted.toUpperCase());
      return json(
        rows.slice((page - 1) * limit, page * limit).map(couponDto),
        200,
        pageMeta(page, limit, rows.length),
      );
    }),
    http.post(`${API}/admin/coupons`, async ({ request }) =>
      change(request, (body) => {
        const code = String(body.code).toUpperCase();
        if (coupons.some((c) => c.code === code)) {
          return fail(409, 'DUPLICATE_RESOURCE', `Coupon code ${code} already exists.`, [
            { field: 'code', code: 'DUPLICATE', message: `Coupon code ${code} already exists.` },
          ]);
        }
        if (body.usageLimitEnabled === true && body.usageLimit === 0) {
          return invalid('usageLimit', 'Must be at least 1 when usage limit is enabled.');
        }
        counter += 1;
        const row = coupon(`71000000-0000-4000-8000-000000000${counter}`, code, {
          ...(body as Partial<CouponRow>),
          code,
          startsAt: iso(body.startsAt),
          expiresAt: iso(body.expiresAt),
          applicability: { ...noTargets(), ...(body.applicability as Partial<Applicability>) },
        });
        coupons.push(row);
        return json(couponDto(row), 201);
      }),
    ),
    http.get(`${API}/admin/coupons/:couponId`, ({ request, params }) => {
      seen(request);
      const row = findCoupon(params.couponId);
      return row === undefined ? fail(404, 'NOT_FOUND', 'Coupon not found.') : json(couponDto(row));
    }),
    http.patch(`${API}/admin/coupons/:couponId`, async ({ request, params }) =>
      change(request, (body) => {
        const row = findCoupon(params.couponId);
        if (row === undefined) return fail(404, 'NOT_FOUND', 'Coupon not found.');
        if (body.code !== undefined && body.code !== row.code && row.usedCount > 0) {
          return invalid('code', 'The code cannot be changed after the coupon has been used.');
        }
        if (typeof body.usageLimit === 'number' && body.usageLimit < row.usedCount) {
          return invalid(
            'usageLimit',
            `Cannot be lower than redemptions already used (${row.usedCount}).`,
          );
        }
        Object.assign(row, body, {
          ...(body.startsAt !== undefined ? { startsAt: iso(body.startsAt) } : {}),
          ...(body.expiresAt !== undefined ? { expiresAt: iso(body.expiresAt) } : {}),
          updatedAt: '2026-12-24T10:00:00.000Z',
        });
        return json(couponDto(row));
      }),
    ),
    http.delete(`${API}/admin/coupons/:couponId`, async ({ request, params }) =>
      change(request, () => {
        const row = findCoupon(params.couponId);
        if (row === undefined) return fail(404, 'NOT_FOUND', 'Coupon not found.');
        if (row.usedCount > 0 || usage.some((u) => u.couponId === row.id)) {
          return fail(409, 'CONFLICT', 'This coupon has been used and can only be deactivated.', [
            {
              code: 'IN_USE',
              message: 'This coupon has been used and can only be deactivated.',
            },
          ]);
        }
        coupons.splice(coupons.indexOf(row), 1);
        return json({ id: row.id, deleted: true });
      }),
    ),
    http.get(`${API}/admin/coupons/:couponId/usage`, ({ request, params }) => {
      const url = seen(request);
      const status = url.searchParams.get('status');
      const page = Number(url.searchParams.get('page') ?? 1);
      const limit = Number(url.searchParams.get('limit') ?? 25);
      const all = usage.filter((u) => u.couponId === params.couponId);
      const rows = all.filter((u) => status === null || u.status === status);
      const count = (s: string) => all.filter((u) => u.status === s).length;
      return json(
        rows.slice((page - 1) * limit, page * limit).map(({ couponId: _c, ...u }) => ({
          ...u,
          customer: { ...u.customer, email: canSeePii ? u.customer.email : MASK(u.customer.email) },
        })),
        200,
        pageMeta(page, limit, rows.length, {
          summary: {
            redeemed: count('REDEEMED'),
            reserved: count('RESERVED'),
            released: count('RELEASED'),
            totalDiscount: '18500.00',
          },
        }),
      );
    }),

    http.get(`${API}/admin/promotions`, ({ request }) => {
      const url = seen(request);
      const q = url.searchParams.get('q');
      const status = url.searchParams.get('status');
      const scope = url.searchParams.get('scope');
      const page = Number(url.searchParams.get('page') ?? 1);
      const limit = Number(url.searchParams.get('limit') ?? 25);
      const rows = promotions
        .filter((p) => q === null || p.name.toLowerCase().includes(q.toLowerCase()))
        .filter((p) => status === null || effective(p) === status)
        .filter((p) => scope === null || p.scope === scope);
      return json(
        rows.slice((page - 1) * limit, page * limit).map(promotionDto),
        200,
        pageMeta(page, limit, rows.length),
      );
    }),
    http.post(`${API}/admin/promotions`, async ({ request }) =>
      change(request, (body) => {
        if (promotions.some((p) => p.name.toLowerCase() === String(body.name).toLowerCase())) {
          return fail(
            409,
            'DUPLICATE_RESOURCE',
            `Promotion "${String(body.name)}" already exists.`,
            [
              {
                field: 'name',
                code: 'DUPLICATE',
                message: `Promotion "${String(body.name)}" already exists.`,
              },
            ],
          );
        }
        counter += 1;
        const { status, ...rest } = body;
        const row = promotion(`72000000-0000-4000-8000-000000000${counter}`, String(body.name), {
          ...(rest as Partial<PromotionRow>),
          includeDescendants:
            body.scope === 'CATEGORY' ? ((body.includeDescendants as boolean) ?? true) : null,
          startsAt: iso(body.startsAt),
          endsAt: iso(body.endsAt),
          priority: (body.priority as number | undefined) ?? 50,
          storedStatus: 'DRAFT',
        });
        if (status === 'SCHEDULED') row.storedStatus = schedule(row);
        promotions.push(row);
        return json(promotionDto(row), 201);
      }),
    ),
    http.get(`${API}/admin/promotions/:promotionId`, ({ request, params }) => {
      seen(request);
      const row = findPromotion(params.promotionId);
      return row === undefined
        ? fail(404, 'NOT_FOUND', 'Promotion not found.')
        : json(promotionDto(row));
    }),
    http.patch(`${API}/admin/promotions/:promotionId`, async ({ request, params }) =>
      change(request, (body) => {
        const row = findPromotion(params.promotionId);
        if (row === undefined) return fail(404, 'NOT_FOUND', 'Promotion not found.');
        if (
          ended(row) &&
          (body.startsAt !== undefined || body.endsAt !== undefined || body.status !== undefined)
        ) {
          return fail(
            409,
            'INVALID_STATE_TRANSITION',
            'This promotion has ended and is final: its dates and status cannot be changed. Create a new promotion instead.',
          );
        }
        const current = effective(row);
        if (body.status !== undefined && current !== 'DRAFT' && current !== 'SCHEDULED') {
          return fail(
            409,
            'INVALID_STATE_TRANSITION',
            `A ${current.toLowerCase()} promotion cannot be set to ${String(body.status)}.`,
          );
        }
        const { status, ...rest } = body;
        Object.assign(row, rest, {
          ...(body.startsAt !== undefined ? { startsAt: iso(body.startsAt) } : {}),
          ...(body.endsAt !== undefined ? { endsAt: iso(body.endsAt) } : {}),
        });
        if (status === 'DRAFT') row.storedStatus = 'DRAFT';
        if (status === 'SCHEDULED') row.storedStatus = schedule(row);
        return json(promotionDto(row));
      }),
    ),
    http.delete(`${API}/admin/promotions/:promotionId`, async ({ request, params }) =>
      change(request, () => {
        const row = findPromotion(params.promotionId);
        if (row === undefined) return fail(404, 'NOT_FOUND', 'Promotion not found.');
        const status = effective(row);
        const applied = appliedToOrders.has(row.id);
        if (!['DRAFT', 'SCHEDULED', 'EXPIRED'].includes(status) || applied) {
          const message = applied
            ? 'This promotion was applied to orders and cannot be deleted.'
            : `A ${status.toLowerCase()} promotion cannot be deleted; pause it instead.`;
          return fail(409, 'CONFLICT', message, [{ code: 'IN_USE', message }]);
        }
        promotions.splice(promotions.indexOf(row), 1);
        return json({ id: row.id, deleted: true });
      }),
    ),
    http.post(`${API}/admin/promotions/:promotionId/pause`, async ({ request, params }) =>
      change(request, () => {
        const row = findPromotion(params.promotionId);
        if (row === undefined) return fail(404, 'NOT_FOUND', 'Promotion not found.');
        const status = effective(row);
        if (status !== 'ACTIVE' && status !== 'SCHEDULED') {
          return fail(
            409,
            'INVALID_STATE_TRANSITION',
            `A ${status.toLowerCase()} promotion cannot be paused.`,
          );
        }
        row.storedStatus = 'PAUSED';
        return json(promotionDto(row));
      }),
    ),
    http.post(`${API}/admin/promotions/:promotionId/resume`, async ({ request, params }) =>
      change(request, () => {
        const row = findPromotion(params.promotionId);
        if (row === undefined) return fail(404, 'NOT_FOUND', 'Promotion not found.');
        if (row.storedStatus !== 'PAUSED') {
          return fail(
            409,
            'INVALID_STATE_TRANSITION',
            `A ${effective(row).toLowerCase()} promotion cannot be resumed.`,
          );
        }
        row.storedStatus = schedule(row);
        return json(promotionDto(row));
      }),
    ),

    // Lookups of the pickers ----------------------------------------------------------------------
    http.get(`${API}/admin/categories`, ({ request }) => {
      seen(request);
      const node = (id: string, name: string, depth: number, parentId: string | null) => ({
        id,
        parentId,
        name,
        slug: name.toLowerCase(),
        depth,
        status: 'ACTIVE',
      });
      return json([
        {
          ...node(MK.earrings, 'Earrings', 1, null),
          children: [{ ...node(MK.jhumkas, 'Jhumkas', 2, MK.earrings), children: [] }],
        },
        { ...node(MK.necklaces, 'Necklaces', 1, null), children: [] },
      ]);
    }),
    http.get(`${API}/admin/brands`, ({ request }) => {
      seen(request);
      return json(
        [
          { id: MK.aurum, name: 'Aurum', slug: 'aurum', status: 'ACTIVE' },
          { id: MK.kalaa, name: 'Kalaa', slug: 'kalaa', status: 'INACTIVE' },
        ],
        200,
        pageMeta(1, 100, 2),
      );
    }),
    http.get(`${API}/admin/collections`, ({ request }) => {
      seen(request);
      return json(
        [{ id: MK.bridalEdit, name: 'The Bridal Edit', status: 'ACTIVE' }],
        200,
        pageMeta(1, 100, 1),
      );
    }),
    http.get(`${API}/admin/products`, ({ request }) => {
      const url = seen(request);
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const rows = [
        { id: MK.kundan, name: 'Kundan jhumkas', slug: 'kundan', status: 'ACTIVE' },
        { id: MK.pearl, name: 'Pearl studs', slug: 'pearl', status: 'DRAFT' },
      ]
        .filter((p) => p.name.toLowerCase().includes(q))
        .map((p) => ({ ...p, primaryImageUrl: null }));
      return json(rows, 200, pageMeta(1, 20, rows.length));
    }),
    http.get(`${API}/admin/products/:productId`, ({ request, params }) => {
      seen(request);
      const names: Record<string, string> = {
        [MK.kundan]: 'Kundan jhumkas',
        [MK.pearl]: 'Pearl studs',
      };
      const name = names[String(params.productId)];
      return name === undefined
        ? fail(404, 'NOT_FOUND', 'Product not found.')
        : json({ id: params.productId, name });
    }),
  );

  return { coupons, usage, promotions };
}

// Rendering ---------------------------------------------------------------------------------------

const guarded = (perm: string, children: RouteObject[]): RouteObject => ({
  element: createElement(RequirePermission, { perm }),
  children,
});

const marketingRoutes: RouteObject[] = [
  { path: 'login', element: createElement('h1', null, 'Sign in') },
  {
    Component: RequireStaffAuth,
    children: [
      guarded('coupons.view', [
        { path: 'coupons', Component: CouponListPage },
        { path: 'coupons/:couponId', Component: CouponEditPage },
      ]),
      guarded('coupons.create', [{ path: 'coupons/new', Component: CouponEditPage }]),
      guarded('promotions.view', [
        { path: 'promotions', Component: PromotionListPage },
        { path: 'promotions/:promotionId', Component: PromotionEditPage },
      ]),
      guarded('promotions.create', [{ path: 'promotions/new', Component: PromotionEditPage }]),
      { path: 'orders/:orderId', element: createElement('h1', null, 'Order page') },
      { path: '*', Component: NotFoundPage },
    ],
  },
];

export function renderMarketing(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const router = createMemoryRouter(marketingRoutes, { initialEntries: [path] });
  const view = render(
    createElement(AppProviders, {
      queryClient,
      children: createElement(RouterProvider, { router }),
    }),
  );
  const location = (): string => `${router.state.location.pathname}${router.state.location.search}`;
  return { ...view, router, location, user: userEvent.setup() };
}
