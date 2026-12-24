/**
 * A small in-memory API for the customer screens. Shapes and rules follow ecommerce-api
 * `modules/customers` (customers.service.ts, customers.schemas.ts, customers.repository.ts).
 * `requireReauthOnce()` makes the next status change answer 403 `REAUTH_REQUIRED` until
 * `POST /admin/auth/reauth` gets "right one".
 */
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

import { AppProviders } from '@/app/App';
import type {
  CustomerDetail,
  CustomerListItem,
  CustomerRecentOrder,
  CustomerStatus,
} from '@/features/customers';
import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { CustomerDetailPage } from '@/routes/pages/customers/CustomerDetailPage';
import { CustomerListPage } from '@/routes/pages/customers/CustomerListPage';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';

const id = (n: number) => `48000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const CUSTOMER_IDS = {
  meera: id(1),
  kabir: id(2),
  unverified: id(3),
  disabled: id(4),
  anonymised: id(5),
  unknown: id(999),
};

const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}T06:30:00.000Z`;

function recent(n: number, overrides: Partial<CustomerRecentOrder> = {}): CustomerRecentOrder {
  return {
    id: `49000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    orderNumber: `ORD-2612${String(10 + n)}-0000${n}`,
    status: 'DELIVERED',
    paymentStatus: 'CAPTURED',
    itemCount: 2,
    grandTotal: '2499.00',
    placedAt: day(10 + n),
    ...overrides,
  };
}

function customer(n: number, overrides: Partial<CustomerDetail> = {}): CustomerDetail {
  const base: CustomerDetail = {
    id: id(n),
    name: `Customer ${String(n).padStart(2, '0')}`,
    firstName: `Customer ${String(n).padStart(2, '0')}`,
    lastName: null,
    email: `customer${n}@example.com`,
    phone: null,
    status: 'ACTIVE',
    emailVerified: true,
    phoneVerified: false,
    lastLoginAt: null,
    // Customer 01 is the newest; each next one registered a day earlier (wrapping in December).
    createdAt: day(30 - (n % 28)),
    updatedAt: day(30 - (n % 28)),
    anonymizedAt: null,
    addresses: [],
    orderSummary: { orderCount: 0, totalSpent: '0.00', lastOrderAt: null, recentOrders: [] },
    reviewCount: 0,
    notificationPreferences: [],
    consents: [],
  };
  return { ...base, ...overrides };
}

function seed(): CustomerDetail[] {
  const list: CustomerDetail[] = [
    customer(1, {
      name: 'Meera Iyer',
      firstName: 'Meera',
      lastName: 'Iyer',
      email: 'meera@example.com',
      phone: '+919876543210',
      phoneVerified: true,
      lastLoginAt: day(23),
      reviewCount: 2,
      addresses: [
        {
          id: '4a000000-0000-4000-8000-000000000001',
          label: 'Home',
          fullName: 'Meera Iyer',
          phone: '+919876543210',
          line1: '12 Lake Road',
          line2: null,
          landmark: 'Near the temple',
          city: 'Chennai',
          district: null,
          stateCode: 'TN',
          postalCode: '600001',
          countryCode: 'IN',
          companyName: null,
          gstin: null,
          isDefault: true,
          createdAt: day(2),
        },
        {
          id: '4a000000-0000-4000-8000-000000000002',
          label: null,
          fullName: 'Meera Iyer',
          phone: '+919876543210',
          line1: '4th Floor, Tidel Park',
          line2: null,
          landmark: null,
          city: 'Chennai',
          district: null,
          stateCode: 'TN',
          postalCode: '600113',
          countryCode: 'IN',
          companyName: 'Iyer Designs',
          gstin: '33ABCDE1234F1Z5',
          isDefault: false,
          createdAt: day(3),
        },
      ],
      orderSummary: {
        orderCount: 2,
        totalSpent: '18498.00',
        lastOrderAt: day(13),
        recentOrders: [
          recent(3, { status: 'CANCELLED', paymentStatus: 'REFUNDED', grandTotal: '999.00' }),
          recent(2, { status: 'SHIPPED', grandTotal: '15999.00', itemCount: 1 }),
          recent(1),
        ],
      },
      notificationPreferences: [
        { channel: 'EMAIL', category: 'MARKETING', isOptedIn: true, optedOutAt: null },
        { channel: 'WHATSAPP', category: 'MARKETING', isOptedIn: false, optedOutAt: day(20) },
      ],
      consents: [
        {
          channel: 'EMAIL',
          category: 'MARKETING',
          source: 'signup',
          textVersion: 'v1',
          consentedAt: day(2),
        },
      ],
    }),
    customer(2, {
      name: 'Kabir Shah',
      firstName: 'Kabir',
      lastName: 'Shah',
      email: 'kabir@example.com',
      phone: '+919812345678',
      status: 'SUSPENDED',
      orderSummary: {
        orderCount: 5,
        totalSpent: '42000.00',
        lastOrderAt: day(9),
        recentOrders: [recent(4, { grandTotal: '8400.00' })],
      },
    }),
    customer(3, {
      name: 'Nisha Verma',
      firstName: 'Nisha',
      lastName: 'Verma',
      email: 'nisha@example.com',
      status: 'PENDING_VERIFICATION',
      emailVerified: false,
    }),
    customer(4, {
      name: 'Old Account',
      firstName: 'Old',
      lastName: 'Account',
      email: 'old@example.com',
      status: 'DISABLED',
    }),
    customer(5, {
      name: 'Deleted Customer',
      firstName: 'Deleted',
      lastName: 'Customer',
      email: 'deleted-5@anonymised.invalid',
      status: 'DISABLED',
      anonymizedAt: day(15),
    }),
  ];
  for (let n = 6; n <= 27; n += 1) list.push(customer(n));
  return list;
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

const listItem = (c: CustomerDetail): CustomerListItem => ({
  id: c.id,
  name: c.name,
  email: c.email,
  phone: c.phone,
  status: c.status,
  emailVerified: c.emailVerified,
  orderCount: c.orderSummary.orderCount,
  totalSpent: c.orderSummary.totalSpent,
  lastOrderAt: c.orderSummary.lastOrderAt,
  createdAt: c.createdAt,
});

const TARGETS = ['ACTIVE', 'SUSPENDED', 'DISABLED'];

/** Registers the handlers with fresh data; returns the data so a test can change it. */
export function customersApi() {
  reauthNeeded = false;
  const customers = seed();
  const find = (customerId: unknown) => customers.find((c) => c.id === customerId);

  server.use(
    http.post(`${API}/admin/auth/reauth`, async ({ request }) => {
      const body = (await record(request)) as { password?: string };
      if (body.password !== 'right one') {
        return bad(401, 'INVALID_CREDENTIALS', 'Password is incorrect.');
      }
      reauthNeeded = false;
      return HttpResponse.json(envelope({ reauthenticated: true }));
    }),

    http.get(`${API}/admin/customers`, ({ request }) => {
      const p = seen(request).searchParams;
      const page = Number(p.get('page') ?? '1');
      const limit = Number(p.get('limit') ?? '25');
      if (limit > 100) return bad(422, 'VALIDATION_ERROR', 'One or more fields are invalid.');
      const q = p.get('q')?.toLowerCase();
      const digits = (q ?? '').replace(/\D/g, '');
      const status = p.get('status');
      const from = p.get('from');
      const to = p.get('to');
      const minOrders = Number(p.get('minOrders') ?? '0');
      const sort = p.get('sort') ?? '-createdAt';
      const rows = customers.filter((c) => {
        if (status !== null && c.status !== status) return false;
        const registered = c.createdAt.slice(0, 10);
        if (from !== null && registered < from) return false;
        if (to !== null && registered > to) return false;
        if (minOrders > 0 && c.orderSummary.orderCount < minOrders) return false;
        if (q !== undefined) {
          const hit =
            c.firstName.toLowerCase().includes(q) ||
            (c.lastName ?? '').toLowerCase().includes(q) ||
            c.email.includes(q) ||
            (digits.length >= 4 && (c.phone ?? '').includes(digits));
          if (!hit) return false;
        }
        return true;
      });
      rows.sort((a, b) => {
        if (sort === '-totalSpent') {
          return Number(b.orderSummary.totalSpent) - Number(a.orderSummary.totalSpent);
        }
        if (sort === '-orderCount') return b.orderSummary.orderCount - a.orderSummary.orderCount;
        const order = a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
        return sort === 'createdAt' ? order : -order;
      });
      const slice = rows.slice((page - 1) * limit, page * limit).map(listItem);
      return HttpResponse.json(envelope(slice, pageMeta(page, limit, rows.length)));
    }),

    http.get(`${API}/admin/customers/:customerId`, ({ request, params }) => {
      seen(request);
      const c = find(params.customerId);
      return c === undefined
        ? bad(404, 'NOT_FOUND', 'Customer not found.')
        : HttpResponse.json(envelope(c));
    }),

    http.patch(`${API}/admin/customers/:customerId/status`, async ({ request, params }) => {
      const body = (await record(request)) as { status?: string; reason?: string };
      if (reauthNeeded) {
        return bad(403, 'REAUTH_REQUIRED', 'Please confirm your password to continue.');
      }
      const c = find(params.customerId);
      if (c === undefined) return bad(404, 'NOT_FOUND', 'Customer not found.');
      const reason = (body.reason ?? '').trim();
      if (!TARGETS.includes(body.status ?? '') || reason === '' || reason.length > 500) {
        return bad(422, 'VALIDATION_ERROR', 'One or more fields are invalid.', [
          {
            field: 'reason',
            code: 'too_small',
            message: 'Too small: expected string to have >=1 characters',
          },
        ]);
      }
      if (c.status === body.status) {
        return bad(409, 'INVALID_STATE_TRANSITION', `The account is already ${body.status}.`);
      }
      if (c.status === 'PENDING_VERIFICATION' && body.status === 'ACTIVE') {
        return bad(
          409,
          'INVALID_STATE_TRANSITION',
          'An unverified account becomes active when the customer verifies their email.',
        );
      }
      c.status = body.status as CustomerStatus;
      return HttpResponse.json(envelope({ id: c.id, status: c.status, sessionsRevoked: 2 }));
    }),
  );
  return customers;
}

/**
 * The customer pages are not in the app's route tree yet, so tests mount them in a small tree
 * of their own, behind the same guards and inside the application's providers.
 */
export function renderCustomerPages(path: string, state?: unknown) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const routes: RouteObject[] = [
    { path: 'login', element: createElement('h1', null, 'Sign in') },
    {
      Component: RequireStaffAuth,
      children: [
        {
          element: createElement(RequirePermission, { perm: 'customers.view' }),
          children: [
            { path: 'customers', Component: CustomerListPage },
            { path: 'customers/:customerId', Component: CustomerDetailPage },
          ],
        },
      ],
    },
  ];
  const router = createMemoryRouter(routes, {
    initialEntries: [state === undefined ? path : { pathname: path, state }],
  });
  const view = render(
    createElement(AppProviders, {
      queryClient,
      children: createElement(RouterProvider, { router }),
    }),
  );
  const location = (): string => `${router.state.location.pathname}${router.state.location.search}`;
  return { ...view, router, location, user: userEvent.setup() };
}
