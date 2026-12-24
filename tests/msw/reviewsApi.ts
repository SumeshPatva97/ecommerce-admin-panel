/**
 * `/admin/reviews` for tests, shaped like ecommerce-api reviews.service.ts (`toAdminDto`,
 * `listAdmin`, `moderate`, `remove`). `requireReauthOnce()` makes the next change answer 403
 * `REAUTH_REQUIRED` until `POST /admin/auth/reauth` gets "right one".
 */
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

import { AppProviders } from '@/app/App';
import type { AdminReview } from '@/features/reviews';
import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { ReviewListPage } from '@/routes/pages/reviews/ReviewListPage';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';

const rid = (n: number) => `5c000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const PRODUCTS = {
  earrings: {
    id: '4a000000-0000-4000-8000-000000000001',
    name: 'Gold Earrings',
    slug: 'gold-earrings',
  },
  ring: { id: '4a000000-0000-4000-8000-000000000002', name: 'Silver Ring', slug: 'silver-ring' },
  necklace: {
    id: '4a000000-0000-4000-8000-000000000003',
    name: 'Pearl Necklace',
    slug: 'pearl-necklace',
  },
};

export const CUSTOMERS = {
  meera: {
    id: '48000000-0000-4000-8000-000000000001',
    name: 'Meera Iyer',
    email: 'meera@example.com',
  },
  kabir: {
    id: '48000000-0000-4000-8000-000000000002',
    name: 'Kabir Shah',
    email: 'kabir@example.com',
  },
};

export const REVIEW_IDS = {
  long: rid(1),
  clasp: rid(2),
  approved: rid(50),
  rejected: rid(60),
};

/** More than 280 characters, with markup that must show as typed. */
export const LONG_BODY =
  'These earrings are <b>not bold</b> but they are beautiful. ' +
  'The finish is even and the clasp feels secure. I wore them to a wedding and got many compliments. '.repeat(
    3,
  ) +
  'The ending sentence is only visible after expanding.';

function review(n: number, overrides: Partial<AdminReview>): AdminReview {
  return {
    id: rid(n),
    product: PRODUCTS.necklace,
    customer: CUSTOMERS.kabir,
    orderNumber: `ORD-2612${String(10 + (n % 10)).padStart(2, '0')}-${String(n).padStart(5, '0')}`,
    variantName: null,
    rating: n % 2 === 0 ? 3 : 5,
    title: `Review ${n}`,
    body: `Nice piece number ${n}, arrived on time.`,
    status: 'PENDING',
    isVerifiedPurchase: true,
    moderatedAt: null,
    moderatedById: null,
    createdAt: `2026-12-${String(Math.max(1, 23 - Math.floor(n / 3))).padStart(2, '0')}T06:30:00.000Z`,
    ...overrides,
  };
}

function seed(): AdminReview[] {
  return [
    review(1, {
      product: PRODUCTS.earrings,
      customer: CUSTOMERS.meera,
      orderNumber: 'ORD-261212-00002',
      variantName: 'Gold / Small',
      rating: 4,
      title: 'Lovely earrings',
      body: LONG_BODY,
      createdAt: '2026-12-24T08:00:00.000Z',
    }),
    review(2, {
      product: PRODUCTS.ring,
      rating: 2,
      title: null,
      body: 'Clasp broke after a week.',
      createdAt: '2026-12-24T07:00:00.000Z',
    }),
    ...Array.from({ length: 24 }, (_, i) => review(10 + i, {})),
    review(50, {
      product: PRODUCTS.earrings,
      rating: 5,
      title: 'Perfect gift',
      status: 'APPROVED',
      moderatedAt: '2026-12-22T10:00:00.000Z',
      moderatedById: 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',
    }),
    review(51, { status: 'APPROVED', moderatedAt: '2026-12-21T10:00:00.000Z' }),
    review(52, { status: 'APPROVED', moderatedAt: '2026-12-20T10:00:00.000Z' }),
    review(60, {
      product: PRODUCTS.ring,
      rating: 1,
      title: 'Spam link',
      status: 'REJECTED',
      moderatedAt: '2026-12-22T11:00:00.000Z',
    }),
    review(61, { status: 'REJECTED', moderatedAt: '2026-12-19T11:00:00.000Z' }),
  ];
}

let reauthNeeded = false;
export function requireReauthOnce(): void {
  reauthNeeded = true;
}

const bad = (
  status: number,
  code: string,
  message: string,
  details?: { field?: string; code: string; message: string }[],
) => HttpResponse.json(errorEnvelope(code, message, details), { status });

/** Registers the handlers with fresh data; returns the data so a test can change it. */
export function reviewsApi() {
  reauthNeeded = false;
  const reviews = seed();
  const find = (id: unknown) => reviews.find((r) => r.id === id);
  const moderate =
    (to: AdminReview['status'], from: AdminReview['status'][]) =>
    async ({ request, params }: { request: Request; params: Record<string, unknown> }) => {
      const body = (await record(request)) as { reason?: string } | undefined;
      if (reauthNeeded) {
        return bad(403, 'REAUTH_REQUIRED', 'Please confirm your password to continue.');
      }
      const r = find(params.reviewId);
      if (r === undefined) return bad(404, 'NOT_FOUND', 'Review not found.');
      if (to === 'REJECTED') {
        const reason = (body?.reason ?? '').trim();
        if (reason.length < 3 || reason.length > 300) {
          return bad(422, 'VALIDATION_ERROR', 'One or more fields are invalid.', [
            { field: 'reason', code: 'too_small', message: 'Too small' },
          ]);
        }
      }
      if (!from.includes(r.status)) {
        return bad(
          409,
          'INVALID_STATE_TRANSITION',
          `A ${r.status.toLowerCase()} review cannot be changed.`,
        );
      }
      r.status = to;
      r.moderatedAt = '2026-12-24T10:00:00.000Z';
      return HttpResponse.json(envelope(r));
    };

  server.use(
    http.post(`${API}/admin/auth/reauth`, async ({ request }) => {
      const body = (await record(request)) as { password?: string };
      if (body.password !== 'right one') {
        return bad(401, 'INVALID_CREDENTIALS', 'Password is incorrect.');
      }
      reauthNeeded = false;
      return HttpResponse.json(envelope({ reauthenticated: true }));
    }),

    http.get(`${API}/admin/reviews`, ({ request }) => {
      const p = seen(request).searchParams;
      const page = Number(p.get('page') ?? '1');
      const limit = Number(p.get('limit') ?? '25');
      const status = p.get('status') ?? 'PENDING';
      const rating = p.get('rating');
      const productId = p.get('productId');
      const q = p.get('q')?.toLowerCase();
      const from = p.get('from');
      const to = p.get('to');
      const rows = reviews
        .filter((r) => {
          if (status !== 'ALL' && r.status !== status) return false;
          if (rating !== null && r.rating !== Number(rating)) return false;
          if (productId !== null && r.product.id !== productId) return false;
          if (
            q !== undefined &&
            !(r.title ?? '').toLowerCase().includes(q) &&
            !(r.body ?? '').toLowerCase().includes(q)
          ) {
            return false;
          }
          const day = r.createdAt.slice(0, 10);
          if (from !== null && day < from) return false;
          if (to !== null && day > to) return false;
          return true;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
      const slice = rows.slice((page - 1) * limit, page * limit);
      return HttpResponse.json(envelope(slice, pageMeta(page, limit, rows.length)));
    }),

    http.post(
      `${API}/admin/reviews/:reviewId/approve`,
      moderate('APPROVED', ['PENDING', 'REJECTED']),
    ),
    http.post(
      `${API}/admin/reviews/:reviewId/reject`,
      moderate('REJECTED', ['PENDING', 'APPROVED']),
    ),

    http.delete(`${API}/admin/reviews/:reviewId`, async ({ request, params }) => {
      await record(request);
      if (reauthNeeded) {
        return bad(403, 'REAUTH_REQUIRED', 'Please confirm your password to continue.');
      }
      const index = reviews.findIndex((r) => r.id === params.reviewId);
      if (index === -1) return bad(404, 'NOT_FOUND', 'Review not found.');
      reviews.splice(index, 1);
      return HttpResponse.json(envelope({ id: params.reviewId, deleted: true }));
    }),
  );
  return reviews;
}

/**
 * The review page is not in the app's route tree yet, so tests mount it in a small tree of its
 * own, behind the same guards and inside the application's providers.
 */
export function renderReviewPages(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const routes: RouteObject[] = [
    { path: 'login', element: createElement('h1', null, 'Sign in') },
    {
      Component: RequireStaffAuth,
      children: [
        {
          element: createElement(RequirePermission, { perm: 'reviews.view' }),
          children: [{ path: 'reviews', Component: ReviewListPage }],
        },
      ],
    },
  ];
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const view = render(
    createElement(AppProviders, {
      queryClient,
      children: createElement(RouterProvider, { router }),
    }),
  );
  const location = (): string => `${router.state.location.pathname}${router.state.location.search}`;
  return { ...view, router, location, user: userEvent.setup() };
}
