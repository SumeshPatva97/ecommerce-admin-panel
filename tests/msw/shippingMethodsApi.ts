/**
 * A small in-memory API for the shipping method screens. Shapes and rules follow ecommerce-api
 * `modules/shipping` (shipping.methods.ts, shipping.schemas.ts): unique code and name, soft
 * delete refused while orders use the method (409 `IN_USE`). `requireMethodReauthOnce()` makes the
 * next change answer 403 `REAUTH_REQUIRED` until `POST /admin/auth/reauth` gets "right one".
 */
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

import { AppProviders } from '@/app/App';
import type { ShippingMethod } from '@/features/shipments';
import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { ShipmentListPage } from '@/routes/pages/shipments/ShipmentListPage';
import {
  ShippingMethodEditPage,
  ShippingMethodListPage,
} from '@/routes/pages/shipments/ShippingMethodsPages';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';

const methodId = (n: number) => `53000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const METHODS = { standard: methodId(1), express: methodId(2), old: methodId(3) };
const NOW = '2026-12-25T06:00:00.000Z';

function seed(): ShippingMethod[] {
  const base = {
    description: null,
    freeAbove: null,
    estimatedDaysMin: null,
    estimatedDaysMax: null,
    codAllowed: false,
    codCharge: '0.00',
    deleted: false,
    createdAt: NOW,
    updatedAt: NOW,
  };
  return [
    {
      ...base,
      id: METHODS.standard,
      code: 'STANDARD',
      name: 'Standard delivery',
      description: 'Delivered in 3–5 working days.',
      rateType: 'FREE_ABOVE',
      charge: '79.00',
      estimatedDaysMin: 3,
      estimatedDaysMax: 5,
      codAllowed: true,
      codCharge: '49.00',
      status: 'ACTIVE',
      sortOrder: 0,
    },
    {
      ...base,
      id: METHODS.express,
      code: 'EXPRESS',
      name: 'Express',
      rateType: 'FLAT',
      charge: '149.50',
      freeAbove: '4999.00',
      estimatedDaysMax: 2,
      status: 'INACTIVE',
      sortOrder: 10,
    },
    {
      ...base,
      id: METHODS.old,
      code: 'OLD_POST',
      name: 'Old post',
      rateType: 'FLAT',
      charge: '40.00',
      status: 'INACTIVE',
      sortOrder: 20,
      deleted: true,
    },
  ];
}

let reauthNeeded = false;
export function requireMethodReauthOnce(): void {
  reauthNeeded = true;
}

const bad = (
  status: number,
  code: string,
  message: string,
  details?: { field?: string; code: string; message: string }[],
) => HttpResponse.json(errorEnvelope(code, message, details), { status });

/** Registers the handlers with fresh data; `usedByOrders` lists methods that orders use. */
export function shippingMethodsApi(usedByOrders: string[] = [METHODS.standard]) {
  reauthNeeded = false;
  const methods = seed();
  let counter = 100;
  const find = (id: unknown) => methods.find((m) => m.id === id);
  const notFound = () => bad(404, 'NOT_FOUND', 'Shipping method not found.');
  const duplicate = (body: Record<string, unknown>, selfId?: string) => {
    const other = methods.filter((m) => m.id !== selfId);
    if (body.code !== undefined && other.some((m) => m.code === body.code)) {
      const message = `Shipping method code "${String(body.code)}" already exists.`;
      return bad(409, 'DUPLICATE_RESOURCE', message, [
        { field: 'code', code: 'DUPLICATE', message },
      ]);
    }
    return null;
  };
  const change = async (
    request: Request,
    run: (body: Record<string, unknown>) => Response | Promise<Response>,
  ) => {
    const body = ((await record(request)) ?? {}) as Record<string, unknown>;
    if (reauthNeeded) {
      return bad(403, 'REAUTH_REQUIRED', 'Please confirm your password to continue.');
    }
    return run(body);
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
    http.get(`${API}/admin/shipments`, ({ request }) => {
      seen(request);
      return HttpResponse.json(envelope([], pageMeta(1, 25, 0)));
    }),
    http.get(`${API}/admin/shipping/methods`, ({ request }) => {
      const url = seen(request);
      const status = url.searchParams.get('status');
      const q = url.searchParams.get('q')?.toLowerCase();
      const rows = methods
        .filter((m) =>
          status === 'DELETED' ? m.deleted : !m.deleted && (status === null || m.status === status),
        )
        .filter(
          (m) =>
            q === undefined || m.name.toLowerCase().includes(q) || m.code.toLowerCase().includes(q),
        )
        .sort((a, b) => a.sortOrder - b.sortOrder);
      return HttpResponse.json(envelope(rows, pageMeta(1, 25, rows.length)));
    }),
    http.get(`${API}/admin/shipping/methods/:methodId`, ({ request, params }) => {
      seen(request);
      const m = find(params.methodId);
      return m === undefined ? notFound() : HttpResponse.json(envelope(m));
    }),
    http.post(`${API}/admin/shipping/methods`, ({ request }) =>
      change(request, (body) => {
        const dup = duplicate(body);
        if (dup !== null) return dup;
        const created = {
          ...(body as unknown as ShippingMethod),
          id: methodId(++counter),
          deleted: false,
          createdAt: NOW,
          updatedAt: NOW,
        };
        methods.push(created);
        return HttpResponse.json(envelope(created), { status: 201 });
      }),
    ),
    http.patch(`${API}/admin/shipping/methods/:methodId`, ({ request, params }) =>
      change(request, (body) => {
        const m = find(params.methodId);
        if (m === undefined || m.deleted) return notFound();
        const dup = duplicate(body, m.id);
        if (dup !== null) return dup;
        Object.assign(m, body);
        return HttpResponse.json(envelope(m));
      }),
    ),
    http.delete(`${API}/admin/shipping/methods/:methodId`, ({ request, params }) =>
      change(request, () => {
        const m = find(params.methodId);
        if (m === undefined || m.deleted) return notFound();
        if (usedByOrders.includes(m.id)) {
          const message = 'This shipping method is used by orders; deactivate it instead.';
          return bad(409, 'CONFLICT', message, [{ code: 'IN_USE', message }]);
        }
        m.deleted = true;
        m.status = 'INACTIVE';
        return HttpResponse.json(envelope({ id: m.id, deleted: true }));
      }),
    ),
  );
  return { methods };
}

/** Mounts the shipping method pages behind the same guards as the app. */
export function renderMethodPages(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const routes: RouteObject[] = [
    { path: 'login', element: createElement('h1', null, 'Sign in') },
    {
      Component: RequireStaffAuth,
      children: [
        {
          element: createElement(RequirePermission, { perm: 'shipping.view' }),
          children: [
            { path: 'shipments', Component: ShipmentListPage },
            { path: 'shipping/methods', Component: ShippingMethodListPage },
            { path: 'shipping/methods/:methodId', Component: ShippingMethodEditPage },
          ],
        },
        {
          element: createElement(RequirePermission, { perm: 'shipping.create' }),
          children: [{ path: 'shipping/methods/new', Component: ShippingMethodEditPage }],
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
