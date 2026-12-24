/**
 * A small in-memory API for banners, CMS pages and blocks, the media signature (mock provider)
 * and the category list of the category picker. Shapes and rules follow ecommerce-api
 * `modules/cms` (`cms.service.ts`, `cms.schemas.ts`, `cms.content.ts`).
 * `requireCmsReauthOnce()` makes the next change answer 403 `REAUTH_REQUIRED` until
 * `POST /admin/auth/reauth` succeeds with "right one".
 *
 * `renderCms(path)` renders the CMS pages in a local route tree (the real one does not list them
 * yet) inside the application's own providers.
 */
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

import { AppProviders } from '@/app/App';
import type { Banner, CmsBlock, CmsPage } from '@/features/cms';
import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { BannerEditPage, BannersListPage } from '@/routes/pages/cms/BannersPages';
import { BlockEditPage, BlocksListPage } from '@/routes/pages/cms/BlocksPages';
import { CmsPageEditPage, CmsPagesListPage } from '@/routes/pages/cms/CmsPagesPages';
import { NotFoundPage } from '@/routes/pages/ErrorPages';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';

const at = '2026-12-20T10:00:00.000Z';
const past = '2026-01-01T00:00:00.000Z';
const future = '2099-01-01T00:00:00.000Z';
export const IMG = 'https://res.cloudinary.com/shop/image/upload/v1/banners/hero.jpg';
const STOREFRONT_HOST = 'www.example.com';

export const CMS_IDS = {
  bridal: '70000000-0000-4000-8000-000000000001',
  festive: '70000000-0000-4000-8000-000000000002',
  mid: '70000000-0000-4000-8000-000000000003',
  about: '71000000-0000-4000-8000-000000000001',
  terms: '71000000-0000-4000-8000-000000000002',
  story: '72000000-0000-4000-8000-000000000001',
  intro: '72000000-0000-4000-8000-000000000002',
  earrings: '10000000-0000-4000-8000-000000000001',
};

let reauthNeeded = false;
export function requireCmsReauthOnce(): void {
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
const notFound = (entity: string) => fail(404, 'NOT_FOUND', `${entity} not found.`);
const invalid = (field: string, message: string, code = 'INVALID') =>
  fail(422, 'VALIDATION_ERROR', message, [{ field, code, message }]);
const duplicate = (field: string, message: string) =>
  fail(409, 'DUPLICATE_RESOURCE', message, [{ field, code: 'DUPLICATE', message }]);

function paginate<T>(items: T[], url: URL) {
  const page = Number(url.searchParams.get('page') ?? '1');
  const limit = Number(url.searchParams.get('limit') ?? '25');
  return {
    data: items.slice((page - 1) * limit, page * limit),
    meta: pageMeta(page, limit, items.length),
  };
}

/** `isAllowedHref` of the API: a site path, or https on the storefront host. */
function allowedHref(value: string): boolean {
  if (/^\/(?!\/)[^\s\\]*$/.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === STOREFRONT_HOST;
  } catch {
    return false;
  }
}

function bannerState(b: Banner): Banner['state'] {
  const now = Date.now();
  if (b.status === 'INACTIVE') return 'INACTIVE';
  if (b.endsAt !== null && new Date(b.endsAt).getTime() <= now) return 'EXPIRED';
  if (b.startsAt !== null && new Date(b.startsAt).getTime() > now) return 'SCHEDULED';
  return 'LIVE';
}

const banner = (id: string, extra: Partial<Banner>): Banner => ({
  id,
  placement: 'HOME_HERO',
  title: null,
  image: { desktopUrl: IMG, mobileUrl: null, altText: 'A model wearing jewellery' },
  ctaHref: null,
  categoryId: null,
  startsAt: null,
  endsAt: null,
  sortOrder: 0,
  status: 'ACTIVE',
  state: 'LIVE',
  createdAt: at,
  updatedAt: at,
  ...extra,
});

const cmsPage = (id: string, extra: Partial<CmsPage>): CmsPage => ({
  id,
  slug: 'page',
  title: 'Page',
  pageType: 'GENERIC',
  status: 'DRAFT',
  bodyHtml: '',
  seo: { title: null, description: null },
  version: 1,
  deleted: false,
  createdAt: at,
  updatedAt: at,
  ...extra,
});

const cmsBlock = (id: string, extra: Partial<CmsBlock>): CmsBlock => ({
  id,
  key: 'block',
  type: 'RICH_TEXT',
  placement: 'home',
  content: {},
  categoryId: null,
  sortOrder: 0,
  status: 'ACTIVE',
  createdAt: at,
  updatedAt: at,
  ...extra,
});

/** Banner request body → stored fields (`createBanner` / `updateBanner`). */
function applyBanner(b: Banner, body: Record<string, unknown>): Banner {
  const next: Banner = { ...b, image: { ...b.image }, updatedAt: '2026-12-24T12:00:00.000Z' };
  if (body.placement !== undefined) next.placement = body.placement as Banner['placement'];
  if (body.title !== undefined) next.title = body.title as string | null;
  if (body.desktopImageUrl !== undefined) next.image.desktopUrl = body.desktopImageUrl as string;
  if (body.mobileImageUrl !== undefined) next.image.mobileUrl = body.mobileImageUrl as string;
  if (body.altText !== undefined) next.image.altText = body.altText as string;
  if (body.ctaHref !== undefined) next.ctaHref = body.ctaHref as string | null;
  if (body.categoryId !== undefined) next.categoryId = body.categoryId as string | null;
  if (body.startsAt !== undefined) next.startsAt = body.startsAt as string | null;
  if (body.endsAt !== undefined) next.endsAt = body.endsAt as string | null;
  if (body.sortOrder !== undefined) next.sortOrder = body.sortOrder as number;
  if (body.status !== undefined) next.status = body.status as Banner['status'];
  next.state = bannerState(next);
  return next;
}

export function cmsApi() {
  reauthNeeded = false;
  const banners: Banner[] = [
    banner(CMS_IDS.bridal, { title: 'Bridal edit', ctaHref: '/collections/bridal' }),
    banner(CMS_IDS.festive, {
      title: 'Festive sale',
      startsAt: future,
      state: 'SCHEDULED',
      createdAt: '2026-12-21T10:00:00.000Z',
    }),
    banner(CMS_IDS.mid, {
      placement: 'HOME_MID',
      title: null,
      image: { desktopUrl: IMG, mobileUrl: null, altText: 'Gold bangles on silk' },
      status: 'INACTIVE',
      state: 'INACTIVE',
      endsAt: future,
      startsAt: past,
    }),
  ];
  const pages: CmsPage[] = [
    cmsPage(CMS_IDS.about, {
      slug: 'about-us',
      title: 'About us',
      status: 'PUBLISHED',
      bodyHtml:
        '<h2>Our craft</h2><p>Made by <strong>hand</strong> in <a href="/pages/jaipur" rel="noopener noreferrer">Jaipur</a>.</p>',
      version: 3,
    }),
    cmsPage(CMS_IDS.terms, {
      slug: 'terms-and-conditions',
      title: 'Terms and conditions',
      pageType: 'POLICY',
      bodyHtml: '<p>Sizes:</p><table><tbody><tr><td>S</td><td>M</td></tr></tbody></table>',
    }),
  ];
  const blocks: CmsBlock[] = [
    cmsBlock(CMS_IDS.story, {
      key: 'home.story',
      type: 'BRAND_STORY',
      content: { title: 'Our story', ctaUrl: '/pages/about-us' },
      sortOrder: 0,
    }),
    cmsBlock(CMS_IDS.intro, {
      key: 'home.intro',
      content: { title: 'Welcome', html: '<p>Hello</p>', theme: 'light' },
      sortOrder: 0,
      createdAt: '2026-12-21T10:00:00.000Z',
    }),
  ];
  let counter = 100;
  const newId = (prefix: string) =>
    `${prefix}-0000-4000-8000-${String(counter++).padStart(12, '0')}`;

  /** Runs a change, unless a re-authentication is due. */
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

  const sortedBanners = () =>
    [...banners].sort(
      (a, b) =>
        a.placement.localeCompare(b.placement) ||
        a.sortOrder - b.sortOrder ||
        b.createdAt.localeCompare(a.createdAt),
    );
  const sortedBlocks = () =>
    [...blocks].sort(
      (a, b) =>
        a.placement.localeCompare(b.placement) ||
        a.sortOrder - b.sortOrder ||
        a.createdAt.localeCompare(b.createdAt),
    );
  const checkBanner = (body: Record<string, unknown>): Response | null => {
    if (typeof body.ctaHref === 'string' && !allowedHref(body.ctaHref)) {
      return invalid(
        'ctaHref',
        'Use a site path such as /collections/bridal or an https link to the storefront.',
        'INVALID_URL',
      );
    }
    return null;
  };

  server.use(
    http.post(`${API}/admin/auth/reauth`, async ({ request }) => {
      const body = (await record(request)) as { password?: string };
      if (body.password !== 'right one') {
        return fail(401, 'INVALID_CREDENTIALS', 'Password is incorrect.');
      }
      reauthNeeded = false;
      return json({ reauthenticated: true });
    }),

    // Banners -----------------------------------------------------------------------------------
    http.get(`${API}/admin/banners`, ({ request }) => {
      const url = seen(request);
      const placement = url.searchParams.get('placement');
      const state = url.searchParams.get('state');
      const rows = sortedBanners()
        .map((b) => ({ ...b, state: bannerState(b) }))
        .filter(
          (b) =>
            (placement === null || b.placement === placement) &&
            (state === null || b.state === state),
        );
      const { data, meta } = paginate(rows, url);
      return json(data, 200, meta);
    }),
    http.get(`${API}/admin/banners/:id`, ({ request, params }) => {
      seen(request);
      const row = banners.find((b) => b.id === params.id);
      return row === undefined ? notFound('Banner') : json(row);
    }),
    http.post(`${API}/admin/banners`, ({ request }) =>
      change(request, (body) => {
        const problem = checkBanner(body);
        if (problem !== null) return problem;
        const row = applyBanner(banner(newId('79000000'), {}), body);
        banners.push(row);
        return json(row, 201);
      }),
    ),
    http.patch(`${API}/admin/banners/:id`, ({ request, params }) =>
      change(request, (body) => {
        const index = banners.findIndex((b) => b.id === params.id);
        if (index < 0) return notFound('Banner');
        const problem = checkBanner(body);
        if (problem !== null) return problem;
        const row = applyBanner(banners[index]!, body);
        banners[index] = row;
        return json(row);
      }),
    ),
    http.delete(`${API}/admin/banners/:id`, ({ request, params }) =>
      change(request, () => {
        const index = banners.findIndex((b) => b.id === params.id);
        if (index < 0) return notFound('Banner');
        banners.splice(index, 1);
        return json({ id: params.id, deleted: true });
      }),
    ),

    // Pages -------------------------------------------------------------------------------------
    http.get(`${API}/admin/cms/pages`, ({ request }) => {
      const url = seen(request);
      const status = url.searchParams.get('status');
      const q = url.searchParams.get('q');
      const rows = pages.filter(
        (p) =>
          !p.deleted &&
          (status === null || p.status === status) &&
          (q === null || p.title.includes(q) || p.slug.includes(q)),
      );
      const { data, meta } = paginate(rows, url);
      return json(data, 200, meta);
    }),
    http.get(`${API}/admin/cms/pages/:id`, ({ request, params }) => {
      seen(request);
      const row = pages.find((p) => p.id === params.id && !p.deleted);
      return row === undefined ? notFound('Page') : json(row);
    }),
    http.post(`${API}/admin/cms/pages`, ({ request }) =>
      change(request, (body) => {
        if (pages.some((p) => p.slug === body.slug)) {
          return duplicate('slug', `A page with slug "${String(body.slug)}" exists.`);
        }
        const row = cmsPage(newId('79100000'), {
          slug: body.slug as string,
          title: body.title as string,
          pageType: (body.pageType as string | undefined) ?? 'GENERIC',
          status: (body.status as CmsPage['status'] | undefined) ?? 'DRAFT',
          bodyHtml: (body.bodyHtml as string | undefined) ?? '',
          seo: (body.seo as CmsPage['seo'] | undefined) ?? { title: null, description: null },
        });
        pages.push(row);
        return json(row, 201);
      }),
    ),
    http.patch(`${API}/admin/cms/pages/:id`, ({ request, params }) =>
      change(request, (body) => {
        const index = pages.findIndex((p) => p.id === params.id && !p.deleted);
        if (index < 0) return notFound('Page');
        const before = pages[index]!;
        if (body.slug !== undefined && body.slug !== before.slug) {
          if (pages.some((p) => p.slug === body.slug)) {
            return duplicate('slug', `A page with slug "${String(body.slug)}" exists.`);
          }
        }
        const contentChanged = ['bodyHtml', 'title', 'seo'].some((k) => body[k] !== undefined);
        const row: CmsPage = {
          ...before,
          ...(body as Partial<CmsPage>),
          version: before.version + (contentChanged ? 1 : 0),
          updatedAt: '2026-12-24T12:00:00.000Z',
        };
        pages[index] = row;
        return json(row);
      }),
    ),
    http.delete(`${API}/admin/cms/pages/:id`, ({ request, params }) =>
      change(request, () => {
        const row = pages.find((p) => p.id === params.id && !p.deleted);
        if (row === undefined) return notFound('Page');
        row.deleted = true;
        return json({ id: params.id, deleted: true });
      }),
    ),

    // Blocks ------------------------------------------------------------------------------------
    http.get(`${API}/admin/cms/blocks`, ({ request }) => {
      const url = seen(request);
      const placement = url.searchParams.get('placement');
      const type = url.searchParams.get('type');
      const status = url.searchParams.get('status');
      const rows = sortedBlocks().filter(
        (b) =>
          (placement === null || b.placement === placement) &&
          (type === null || b.type === type) &&
          (status === null || b.status === status),
      );
      const { data, meta } = paginate(rows, url);
      return json(data, 200, meta);
    }),
    http.get(`${API}/admin/cms/blocks/:id`, ({ request, params }) => {
      seen(request);
      const row = blocks.find((b) => b.id === params.id);
      return row === undefined ? notFound('Block') : json(row);
    }),
    http.post(`${API}/admin/cms/blocks`, ({ request }) =>
      change(request, (body) => {
        if (blocks.some((b) => b.key === body.key)) {
          return duplicate('key', `A block with key "${String(body.key)}" exists.`);
        }
        const content = body.content as Record<string, unknown>;
        if (typeof content.ctaUrl === 'string' && !allowedHref(content.ctaUrl)) {
          return invalid(
            'content.ctaUrl',
            'Links must be site-relative paths or allow-listed https URLs.',
            'INVALID_URL',
          );
        }
        const row = cmsBlock(newId('79200000'), body as Partial<CmsBlock>);
        blocks.push(row);
        return json(row, 201);
      }),
    ),
    http.patch(`${API}/admin/cms/blocks/:id`, ({ request, params }) =>
      change(request, (body) => {
        const index = blocks.findIndex((b) => b.id === params.id);
        if (index < 0) return notFound('Block');
        const row = { ...blocks[index]!, ...(body as Partial<CmsBlock>) };
        blocks[index] = row;
        return json(row);
      }),
    ),
    http.delete(`${API}/admin/cms/blocks/:id`, ({ request, params }) =>
      change(request, () => {
        const index = blocks.findIndex((b) => b.id === params.id);
        if (index < 0) return notFound('Block');
        blocks.splice(index, 1);
        return json({ id: params.id, deleted: true });
      }),
    ),

    // Category picker and media -----------------------------------------------------------------
    http.get(`${API}/admin/categories`, ({ request }) => {
      seen(request);
      return json(
        [{ id: CMS_IDS.earrings, name: 'Earrings', slug: 'earrings', status: 'ACTIVE' }],
        200,
        pageMeta(1, 100, 1),
      );
    }),
    http.post(`${API}/admin/media/upload-signature`, async ({ request }) => {
      const body = (await record(request)) as { purpose?: string };
      return json({
        mock: true,
        cloudName: 'mock',
        apiKey: 'mock',
        timestamp: 1798000000,
        signature: 'mock_abc',
        folder: `dev/${body.purpose === 'BANNER' ? 'banners' : 'cms'}`,
        publicId: 'dev/banners/01abc',
        uploadParams: {},
        allowedFormats: ['jpg', 'png', 'webp'],
        maxFileSizeBytes: 5 * 1024 * 1024,
        uploadUrl: 'https://example.invalid/upload',
        expiresAt: '2026-12-24T10:10:00.000Z',
      });
    }),
  );

  return { banners, pages, blocks };
}

// Rendering ---------------------------------------------------------------------------------------

const guarded = (perm: string, children: RouteObject[]): RouteObject => ({
  element: createElement(RequirePermission, { perm }),
  children,
});

const cmsRoutes: RouteObject[] = [
  { path: 'login', element: createElement('h1', null, 'Sign in') },
  {
    Component: RequireStaffAuth,
    children: [
      guarded('banners.view', [
        { path: 'banners', Component: BannersListPage },
        { path: 'banners/:bannerId', Component: BannerEditPage },
      ]),
      guarded('banners.create', [{ path: 'banners/new', Component: BannerEditPage }]),
      guarded('cms.view', [
        { path: 'cms/blocks', Component: BlocksListPage },
        { path: 'cms/blocks/:blockId', Component: BlockEditPage },
        { path: 'cms/pages', Component: CmsPagesListPage },
        { path: 'cms/pages/:pageId', Component: CmsPageEditPage },
      ]),
      guarded('cms.create', [
        { path: 'cms/blocks/new', Component: BlockEditPage },
        { path: 'cms/pages/new', Component: CmsPageEditPage },
      ]),
      { path: '*', Component: NotFoundPage },
    ],
  },
];

export function renderCms(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const router = createMemoryRouter(cmsRoutes, { initialEntries: [path] });
  const view = render(
    createElement(AppProviders, {
      queryClient,
      children: createElement(RouterProvider, { router }),
    }),
  );
  const location = (): string => `${router.state.location.pathname}${router.state.location.search}`;
  return { ...view, router, location, user: userEvent.setup() };
}
