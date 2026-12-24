/**
 * A small in-memory API for the product screens. Shapes and rules follow ecommerce-api
 * `modules/products` (mapper, service, variants and images services), `modules/media` and the
 * list endpoints of categories, brands, attributes and HSN codes. `requireReauthOnce()` makes the
 * next change answer 403 `REAUTH_REQUIRED` until `POST /admin/auth/reauth` gets "right one".
 */
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

import { AppProviders } from '@/app/App';
import type {
  AdminProduct,
  AdminVariant,
  AttributeLink,
  ProductImage,
  ProductStatus,
} from '@/features/products';

import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { ProductCreatePage } from '@/routes/pages/products/ProductCreatePage';
import { ProductEditPage } from '@/routes/pages/products/ProductEditPage';
import { ProductListPage } from '@/routes/pages/products/ProductListPage';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';

const at = '2026-12-20T10:00:00.000Z';
const later = (n: number) => new Date(Date.parse(at) + n * 60_000).toISOString();

export const IDS = {
  earrings: '30000000-0000-4000-8000-000000000001',
  jhumkas: '30000000-0000-4000-8000-000000000002',
  necklaces: '30000000-0000-4000-8000-000000000003',
  brand: '31000000-0000-4000-8000-000000000001',
  size: '32000000-0000-4000-8000-000000000001',
  colour: '32000000-0000-4000-8000-000000000002',
  material: '32000000-0000-4000-8000-000000000003',
  small: '33000000-0000-4000-8000-000000000001',
  medium: '33000000-0000-4000-8000-000000000002',
  gold: '33000000-0000-4000-8000-000000000003',
  silver: '33000000-0000-4000-8000-000000000004',
  brass: '33000000-0000-4000-8000-000000000005',
  jhumka: '34000000-0000-4000-8000-000000000001',
  necklace: '34000000-0000-4000-8000-000000000002',
  jhumkaVariant: '35000000-0000-4000-8000-000000000001',
  necklaceGold: '35000000-0000-4000-8000-000000000002',
  necklaceSilver: '35000000-0000-4000-8000-000000000003',
  necklaceImage: '36000000-0000-4000-8000-000000000001',
  necklaceImage2: '36000000-0000-4000-8000-000000000002',
  anklet: '34000000-0000-4000-8000-000000000003',
};

const ref = (id: string, name: string, slug: string) => ({ id, name, slug });
const CATEGORY_REFS = {
  [IDS.earrings]: ref(IDS.earrings, 'Earrings', 'earrings'),
  [IDS.jhumkas]: ref(IDS.jhumkas, 'Jhumkas', 'jhumkas'),
  [IDS.necklaces]: ref(IDS.necklaces, 'Necklaces', 'necklaces'),
} as Record<string, { id: string; name: string; slug: string }>;
const BRAND = ref(IDS.brand, 'Aanya', 'aanya');

const ATTRIBUTES = [
  { id: IDS.size, name: 'Size', code: 'size', axis: true },
  { id: IDS.colour, name: 'Colour', code: 'colour', axis: true },
  { id: IDS.material, name: 'Material', code: 'material', axis: false },
];
const VALUES = [
  { id: IDS.small, attributeId: IDS.size, value: 'Small', slug: 'small' },
  { id: IDS.medium, attributeId: IDS.size, value: 'Medium', slug: 'medium' },
  { id: IDS.gold, attributeId: IDS.colour, value: 'Gold', slug: 'gold' },
  { id: IDS.silver, attributeId: IDS.colour, value: 'Silver', slug: 'silver' },
  { id: IDS.brass, attributeId: IDS.material, value: 'Brass', slug: 'brass' },
];

function link(valueId: string): AttributeLink {
  const value = VALUES.find((v) => v.id === valueId);
  const attribute = ATTRIBUTES.find((a) => a.id === value?.attributeId);
  if (value === undefined || attribute === undefined) throw new Error(`Unknown value ${valueId}`);
  return {
    attributeId: attribute.id,
    attributeCode: attribute.code,
    attributeName: attribute.name,
    valueId: value.id,
    value: value.value,
    slug: value.slug,
  };
}

const mockUrl = (publicId: string, width: number) =>
  `https://example.invalid/mock-cloudinary/image/upload/f_auto,q_auto,w_${width}/${publicId}`;

function image(id: string, productId: string, n: number, primary: boolean): ProductImage {
  const publicId = `shop/products/${productId}/img${n}`;
  return {
    id,
    publicId,
    url: mockUrl(publicId, 1000),
    thumbUrl: mockUrl(publicId, 160),
    zoomUrl: mockUrl(publicId, 2000),
    altText: `Photo ${n}`,
    variantId: null,
    sortOrder: n - 1,
    isPrimary: primary,
    mediaType: 'IMAGE',
    width: 1200,
    height: 1200,
    format: 'jpg',
  };
}

function variant(
  id: string,
  productId: string,
  sku: string,
  name: string,
  values: string[],
  extra: Partial<AdminVariant> = {},
): AdminVariant {
  return {
    id,
    productId,
    sku,
    barcode: null,
    name,
    combinationKey: values.length === 0 ? 'DEFAULT' : [...values].sort().join('|'),
    isDefault: values.length === 0,
    status: 'ACTIVE',
    sortOrder: 0,
    mrp: '1999.00',
    sellingPrice: '1499.00',
    compareAtPrice: null,
    costPrice: '700.00',
    weightGrams: '12.500',
    dimensionsMm: { length: null, width: null, height: null },
    attributes: values.map(link),
    inventory: { onHand: 5, reserved: 0, available: 5, lowStockThreshold: null },
    imageCount: 0,
    createdAt: at,
    updatedAt: at,
    ...extra,
  };
}

function product(partial: Partial<AdminProduct> & { id: string; name: string }): AdminProduct {
  return {
    productType: 'SIMPLE',
    slug: partial.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    status: 'DRAFT',
    category: CATEGORY_REFS[IDS.jhumkas] ?? BRAND,
    brand: null,
    shortDescription: null,
    description: null,
    careInstructions: null,
    searchKeywords: null,
    hsnCode: null,
    isFeatured: false,
    isNewArrival: false,
    isBestSellerPinned: false,
    publishedAt: null,
    priceRange: { min: null, max: null },
    isInStock: false,
    rating: { average: '0.00', count: 0 },
    totalSold: 0,
    seo: { title: null, description: null },
    legal: {
      countryOfOrigin: null,
      manufacturerName: null,
      manufacturerAddress: null,
      importerName: null,
      importerAddress: null,
    },
    attributeValues: [],
    collections: [],
    variants: [],
    images: [],
    tax: null,
    audit: { createdById: null, updatedById: null, createdAt: at, updatedAt: at },
    ...partial,
  };
}

function seed(): AdminProduct[] {
  const jhumka = product({
    id: IDS.jhumka,
    name: 'Kundan Pearl Jhumkas',
    brand: BRAND,
    hsnCode: '7117',
    tax: { hsnCode: '7117', source: 'PRODUCT', ratePercent: '3.00' },
    variants: [variant(IDS.jhumkaVariant, IDS.jhumka, 'KPJ-001', 'Kundan Pearl Jhumkas', [])],
  });
  const necklace = product({
    id: IDS.necklace,
    name: 'Temple Necklace',
    productType: 'VARIABLE',
    status: 'ACTIVE',
    publishedAt: at,
    category: CATEGORY_REFS[IDS.necklaces] ?? BRAND,
    tax: { hsnCode: null, source: 'CATEGORY', ratePercent: '3.00' },
    variants: [
      variant(IDS.necklaceGold, IDS.necklace, 'TN-GOLD', 'Gold', [IDS.gold]),
      variant(IDS.necklaceSilver, IDS.necklace, 'TN-SILVER', 'Silver', [IDS.silver], {
        sortOrder: 1,
        sellingPrice: '1299.00',
      }),
    ],
    images: [
      image(IDS.necklaceImage, IDS.necklace, 1, true),
      image(IDS.necklaceImage2, IDS.necklace, 2, false),
    ],
  });
  // Enough plain products for a second page of 30.
  const fillers = Array.from({ length: 31 }, (_, i) => {
    const id = `37000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`;
    return product({
      id,
      name: `Bangle ${String(i + 1).padStart(2, '0')}`,
      category: CATEGORY_REFS[IDS.earrings] ?? BRAND,
      status: 'INACTIVE',
      audit: { createdById: null, updatedById: null, createdAt: later(-i - 10), updatedAt: at },
      variants: [
        variant(
          `38000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
          id,
          `BG-${i + 1}`,
          `Bangle ${i + 1}`,
          [],
        ),
      ],
    });
  });
  const anklet = product({
    id: IDS.anklet,
    name: 'Charm Anklet',
    productType: 'VARIABLE',
    category: CATEGORY_REFS[IDS.earrings] ?? BRAND,
  });
  const list = [jhumka, necklace, anklet, ...fillers];
  for (const p of list) refreshListing(p);
  jhumka.audit.createdAt = later(2);
  necklace.audit.createdAt = later(1);
  return list;
}

/** products.repository `refreshListingFields`: price range and stock flag from live variants. */
function refreshListing(p: AdminProduct): void {
  const active = p.variants.filter((v) => v.status === 'ACTIVE');
  const prices = active.map((v) => Number(v.sellingPrice)).sort((a, b) => a - b);
  const money = (n: number | undefined) => (n === undefined ? null : n.toFixed(2));
  p.priceRange = { min: money(prices[0]), max: money(prices[prices.length - 1]) };
  p.isInStock = active.some((v) => (v.inventory?.available ?? 0) > 0);
}

function listItem(p: AdminProduct) {
  const primary = p.images.find((i) => i.isPrimary) ?? p.images[0];
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    productType: p.productType,
    status: p.status,
    category: p.category,
    brand: p.brand,
    variantCount: p.variants.length,
    priceRange: p.priceRange,
    totalAvailable: p.variants.reduce((n, v) => n + (v.inventory?.available ?? 0), 0),
    primaryImageUrl: primary?.thumbUrl ?? null,
    updatedAt: p.audit.updatedAt,
    updatedBy: null,
  };
}

const TRANSITIONS: Record<ProductStatus, ProductStatus[]> = {
  DRAFT: ['ACTIVE', 'ARCHIVED'],
  ACTIVE: ['INACTIVE', 'ARCHIVED'],
  INACTIVE: ['ACTIVE', 'ARCHIVED'],
  ARCHIVED: ['DRAFT'],
};

let reauthNeeded = false;
export function requireReauthOnce(): void {
  reauthNeeded = true;
}

type Options = { media?: 'mock' | 'live' };

let uuidCounter = 0;
const newId = () => `39000000-0000-4000-8000-${String(++uuidCounter).padStart(12, '0')}`;

const bad = (
  status: number,
  code: string,
  message: string,
  details?: { field?: string; code: string; message: string }[],
) => HttpResponse.json(errorEnvelope(code, message, details), { status });

/** Registers the handlers with fresh data; returns the data so a test can look at it. */
export function productsApi(options: Options = {}) {
  reauthNeeded = false;
  uuidCounter = 0;
  const products = seed();
  let clock = 100;
  const tick = () => later(clock++);
  const find = (id: unknown) => products.find((p) => p.id === id);
  const notFound = (what = 'Product') => bad(404, 'NOT_FOUND', `${what} not found.`);
  const variantById = (id: unknown) => {
    for (const p of products) {
      const v = p.variants.find((x) => x.id === id);
      if (v !== undefined) return { p, v };
    }
    return undefined;
  };
  /** Runs a change, unless a re-authentication is due. */
  const change = async (
    request: Request,
    run: (body: Record<string, unknown>, url: URL) => Response,
  ) => {
    const body = ((await record(request)) ?? {}) as Record<string, unknown>;
    if (reauthNeeded) {
      return bad(403, 'REAUTH_REQUIRED', 'Please confirm your password to continue.');
    }
    return run(body, new URL(request.url));
  };
  const stale = (current: string, expected: unknown) =>
    expected !== undefined && expected !== current
      ? bad(409, 'CONFLICT', 'This record was changed by someone else. Reload and retry.', [
          {
            field: 'expectedUpdatedAt',
            code: 'STALE_WRITE',
            message: 'The record changed since it was loaded.',
          },
        ])
      : null;
  const skuTaken = (sku: string, exceptVariant?: string) =>
    products.some((p) => p.variants.some((v) => v.sku === sku && v.id !== exceptVariant));
  const previews = new Map<string, string>();

  server.use(
    http.post(`${API}/admin/auth/reauth`, async ({ request }) => {
      const body = (await record(request)) as { password?: string };
      if (body.password !== 'right one') {
        return bad(401, 'INVALID_CREDENTIALS', 'Password is incorrect.');
      }
      reauthNeeded = false;
      return HttpResponse.json(envelope({ reauthenticated: true }));
    }),

    // Lookups ------------------------------------------------------------------------------------
    http.get(`${API}/admin/categories`, ({ request }) => {
      seen(request);
      const node = (
        id: string,
        parentId: string | null,
        depth: number,
        status = 'ACTIVE',
        children: unknown[] = [],
      ) => ({
        ...CATEGORY_REFS[id],
        parentId,
        depth,
        status,
        children,
      });
      return HttpResponse.json(
        envelope(
          [
            node(IDS.earrings, null, 0, 'ACTIVE', [node(IDS.jhumkas, IDS.earrings, 1)]),
            node(IDS.necklaces, null, 0),
          ],
          { view: 'tree', totalItems: 3 },
        ),
      );
    }),
    http.get(`${API}/admin/categories/:categoryId/attributes`, ({ request, params }) => {
      seen(request);
      const material = ATTRIBUTES[2];
      const rules =
        params.categoryId === IDS.jhumkas && material !== undefined
          ? [
              {
                attributeId: material.id,
                attribute: {
                  ...material,
                  displayType: 'TEXT',
                  isVariantAxis: false,
                  status: 'ACTIVE',
                },
                isRequired: true,
                isVariantAxisDefault: false,
                inheritToChildren: true,
                sortOrder: 0,
                inheritedFrom: null,
              },
            ]
          : [];
      return HttpResponse.json(envelope({ categoryId: params.categoryId, attributes: rules }));
    }),
    http.get(`${API}/admin/brands`, ({ request }) => {
      seen(request);
      return HttpResponse.json(envelope([{ ...BRAND, status: 'ACTIVE' }], pageMeta(1, 100, 1)));
    }),
    http.get(`${API}/admin/attributes`, ({ request }) => {
      seen(request);
      return HttpResponse.json(
        envelope(
          ATTRIBUTES.map((a) => ({
            id: a.id,
            name: a.name,
            code: a.code,
            displayType: 'TEXT',
            isVariantAxis: a.axis,
            status: 'ACTIVE',
          })),
          pageMeta(1, 100, ATTRIBUTES.length),
        ),
      );
    }),
    http.get(`${API}/admin/attributes/:attributeId/values`, ({ request, params }) => {
      seen(request);
      const values = VALUES.filter((v) => v.attributeId === params.attributeId).map((v, i) => ({
        ...v,
        hexColor: null,
        sortOrder: i,
        status: 'ACTIVE',
      }));
      return HttpResponse.json(envelope(values, pageMeta(1, 100, values.length)));
    }),
    http.get(`${API}/admin/tax/hsn-codes`, ({ request }) => {
      seen(request);
      return HttpResponse.json(
        envelope(
          [
            {
              id: 'h-1',
              hsnCode: '7117',
              description: 'Imitation jewellery',
              defaultTaxRate: { id: 't-1', name: 'GST 3%', ratePercent: '3.00' },
            },
          ],
          pageMeta(1, 25, 1),
        ),
      );
    }),

    // Products -----------------------------------------------------------------------------------
    http.get(`${API}/admin/products/check-duplicate`, ({ request }) => {
      const url = seen(request);
      const field = url.searchParams.get('field');
      const value = (url.searchParams.get('value') ?? '').trim();
      const hit =
        field === 'name'
          ? products.find(
              (p) =>
                p.name.toLowerCase() === value.toLowerCase() &&
                p.category.id === url.searchParams.get('categoryId'),
            )
          : field === 'sku'
            ? products.find((p) => p.variants.some((v) => v.sku === value.toUpperCase()))
            : undefined;
      return HttpResponse.json(
        envelope({
          field,
          value,
          normalized: value,
          valid: true,
          available: hit === undefined,
          conflict:
            hit === undefined
              ? null
              : { entity: 'product', id: hit.id, productName: hit.name, deleted: false },
        }),
      );
    }),
    http.get(`${API}/admin/products`, ({ request }) => {
      const url = seen(request);
      const p = url.searchParams;
      const q = p.get('q')?.toLowerCase();
      let rows = products.filter(
        (x) =>
          (q === undefined ||
            x.name.toLowerCase().includes(q) ||
            x.variants.some((v) => v.sku.toLowerCase().startsWith(q))) &&
          (!p.get('status') || x.status === p.get('status')) &&
          (!p.get('productType') || x.productType === p.get('productType')) &&
          (!p.get('categoryId') || x.category.id === p.get('categoryId')) &&
          (!p.get('brandId') || x.brand?.id === p.get('brandId')) &&
          (p.get('stock') !== 'in_stock' || x.isInStock) &&
          (p.get('stock') !== 'out_of_stock' || !x.isInStock),
      );
      const sort = p.get('sort') ?? '-createdAt';
      rows = [...rows].sort((a, b) => {
        if (sort === 'name') return a.name.localeCompare(b.name);
        if (sort === 'createdAt') return a.audit.createdAt.localeCompare(b.audit.createdAt);
        return b.audit.createdAt.localeCompare(a.audit.createdAt);
      });
      const page = Number(p.get('page') ?? '1');
      const limit = Number(p.get('limit') ?? '30');
      return HttpResponse.json(
        envelope(
          rows.slice((page - 1) * limit, page * limit).map(listItem),
          pageMeta(page, limit, rows.length, { sort }),
        ),
      );
    }),
    http.post(`${API}/admin/products`, async ({ request }) =>
      change(request, (body) => {
        const name = String(body.name ?? '');
        const categoryId = String(body.categoryId ?? '');
        if (products.some((x) => x.name === name && x.category.id === categoryId)) {
          return bad(409, 'DUPLICATE_RESOURCE', 'Some values are already in use.', [
            {
              field: 'name',
              code: 'DUPLICATE_RESOURCE',
              message: `A product named "${name}" already exists in this category.`,
            },
          ]);
        }
        const v = body.variant as Record<string, string> | undefined;
        if (v !== undefined && skuTaken(v.sku ?? '')) {
          return bad(409, 'DUPLICATE_RESOURCE', 'Some values are already in use.', [
            {
              field: 'variant.sku',
              code: 'DUPLICATE_RESOURCE',
              message: `SKU ${v.sku} is already used.`,
            },
          ]);
        }
        const id = newId();
        const created = product({
          id,
          name,
          productType: body.productType as AdminProduct['productType'],
          category: CATEGORY_REFS[categoryId] ?? BRAND,
          brand: body.brandId === IDS.brand ? BRAND : null,
          hsnCode: (body.hsnCode as string | null) ?? null,
          shortDescription: (body.shortDescription as string | null) ?? null,
          audit: { createdById: null, updatedById: null, createdAt: tick(), updatedAt: tick() },
          variants:
            v === undefined
              ? []
              : [
                  variant(newId(), id, v.sku ?? '', name, [], {
                    mrp: v.mrp ?? '0.00',
                    sellingPrice: v.sellingPrice ?? '0.00',
                    inventory: { onHand: 0, reserved: 0, available: 0, lowStockThreshold: null },
                  }),
                ],
        });
        refreshListing(created);
        products.push(created);
        const warnings = [
          ...(created.productType === 'VARIABLE'
            ? [{ code: 'NO_VARIANTS', message: 'Generate or add variants before publishing.' }]
            : []),
          { code: 'NO_IMAGES', message: 'Add at least one image before publishing.' },
        ];
        return HttpResponse.json(
          envelope({
            id,
            productType: created.productType,
            name,
            slug: created.slug,
            status: 'DRAFT',
            variants: created.variants.map((x) => ({ id: x.id, sku: x.sku, name: x.name })),
            warnings,
          }),
          { status: 201 },
        );
      }),
    ),
    http.get(`${API}/admin/products/:productId`, ({ request, params }) => {
      seen(request);
      const p = find(params.productId);
      return p === undefined ? notFound() : HttpResponse.json(envelope(p));
    }),
    http.patch(`${API}/admin/products/:productId`, async ({ request, params }) =>
      change(request, (body) => {
        const p = find(params.productId);
        if (p === undefined) return notFound();
        const conflict = stale(p.audit.updatedAt, body.expectedUpdatedAt);
        if (conflict !== null) return conflict;
        if (
          body.slug !== undefined &&
          products.some((x) => x.slug === body.slug && x.id !== p.id)
        ) {
          return bad(409, 'DUPLICATE_RESOURCE', 'Some values are already in use.', [
            {
              field: 'slug',
              code: 'DUPLICATE_RESOURCE',
              message: `Slug "${String(body.slug)}" is already used.`,
            },
          ]);
        }
        const { seo, legal, categoryId, brandId, attributeValueIds, ...rest } = body;
        delete rest.expectedUpdatedAt;
        Object.assign(p, rest);
        if (seo !== undefined) p.seo = seo as AdminProduct['seo'];
        if (legal !== undefined) p.legal = legal as AdminProduct['legal'];
        if (typeof categoryId === 'string') p.category = CATEGORY_REFS[categoryId] ?? p.category;
        if (brandId !== undefined) p.brand = brandId === IDS.brand ? BRAND : null;
        if (Array.isArray(attributeValueIds)) {
          p.attributeValues = (attributeValueIds as string[]).map(link);
        }
        if ('hsnCode' in rest) {
          p.tax =
            rest.hsnCode === '7117'
              ? { hsnCode: '7117', source: 'PRODUCT', ratePercent: '3.00' }
              : null;
        }
        p.audit.updatedAt = tick();
        return HttpResponse.json(envelope(p));
      }),
    ),
    http.patch(`${API}/admin/products/:productId/status`, async ({ request, params }) =>
      change(request, (body) => {
        const p = find(params.productId);
        if (p === undefined) return notFound();
        const to = body.status as ProductStatus;
        if (!TRANSITIONS[p.status].includes(to)) {
          return bad(
            422,
            'INVALID_STATE_TRANSITION',
            `Cannot change status from ${p.status} to ${to}.`,
          );
        }
        if (to === 'ACTIVE') {
          const unmet = [
            ...(p.variants.some((v) => v.status === 'ACTIVE')
              ? []
              : [
                  {
                    field: 'variants',
                    code: 'PUBLISH_REQUIREMENTS_NOT_MET',
                    message:
                      'At least one ACTIVE variant with a selling price above 0 and not above MRP.',
                  },
                ]),
            ...(p.images.length > 0
              ? []
              : [
                  {
                    field: 'images',
                    code: 'PUBLISH_REQUIREMENTS_NOT_MET',
                    message: 'Add at least one image before publishing.',
                  },
                ]),
            ...(p.tax !== null
              ? []
              : [
                  {
                    field: 'hsnCode',
                    code: 'PUBLISH_REQUIREMENTS_NOT_MET',
                    message: 'No tax rate resolves for this product.',
                  },
                ]),
          ];
          if (unmet.length > 0) {
            return bad(422, 'VALIDATION_ERROR', 'Publish requirements are not met.', unmet);
          }
          p.publishedAt ??= tick();
        }
        p.status = to;
        p.audit.updatedAt = tick();
        return HttpResponse.json(envelope({ id: p.id, status: to, publishedAt: p.publishedAt }));
      }),
    ),
    http.delete(`${API}/admin/products/:productId`, async ({ request, params }) =>
      change(request, () => {
        const index = products.findIndex((p) => p.id === params.productId);
        if (index < 0) return notFound();
        products.splice(index, 1);
        return HttpResponse.json(envelope({ id: params.productId, deleted: true }));
      }),
    ),

    // Variants -----------------------------------------------------------------------------------
    http.post(`${API}/admin/products/:productId/variants/generate`, async ({ request, params }) =>
      change(request, (body, url) => {
        const p = find(params.productId);
        if (p === undefined) return notFound();
        if (p.productType === 'SIMPLE') {
          return bad(
            422,
            'INVALID_STATE_TRANSITION',
            'A SIMPLE product has exactly one (default) variant.',
          );
        }
        const axes = body.axes as { attributeId: string; valueIds: string[] }[];
        const defaults = body.defaults as Record<string, string>;
        const base = (body.skuBase as string | undefined) ?? 'SKU';
        const combos = axes.reduce<string[][]>(
          (acc, axis) => acc.flatMap((prefix) => axis.valueIds.map((id) => [...prefix, id])),
          [[]],
        );
        const rows = combos.map((ids) => {
          const key = [...ids].sort().join('|');
          const label = ids.map((id) => link(id).value).join(' / ');
          const existing = p.variants.find((v) => v.combinationKey === key);
          if (existing !== undefined) {
            return {
              combinationKey: key,
              label,
              values: {},
              status: 'EXISTS',
              existingVariantId: existing.id,
              existingVariantStatus: existing.status,
              sku: existing.sku,
              ids,
            };
          }
          const sku = [base, ...ids.map((id) => link(id).slug.toUpperCase().slice(0, 6))].join('-');
          return {
            combinationKey: key,
            label,
            values: {},
            status: 'NEW',
            proposedSku: sku,
            skuValid: true,
            skuAvailable: !skuTaken(sku),
            mrp: defaults.mrp,
            sellingPrice: defaults.sellingPrice,
            skip: false,
            ids,
          };
        });
        const fingerprint = JSON.stringify({ axes, defaults, base });
        if (url.searchParams.get('mode') === 'preview') {
          const token = `pvw_${previews.size + 1}`;
          previews.set(token, fingerprint);
          return HttpResponse.json(
            envelope({
              mode: 'preview',
              previewToken: token,
              expiresAt: tick(),
              totalCombinations: rows.length,
              toCreate: rows.filter((r) => r.status === 'NEW').length,
              existing: rows.filter((r) => r.status !== 'NEW').length,
              conflicts: rows.filter((r) => r.status === 'NEW' && r.skuAvailable === false).length,
              maxVariantsExceeded: false,
              combinations: rows.map(({ ids: _ids, ...r }) => r),
            }),
          );
        }
        if (previews.get(String(body.previewToken)) !== fingerprint) {
          return bad(
            409,
            'CONFLICT',
            'The preview expired or no longer matches the product. Preview again before committing.',
            [
              {
                code: 'PREVIEW_STALE',
                message:
                  'The preview expired or no longer matches the product. Preview again before committing.',
              },
            ],
          );
        }
        const overrides = (body.overrides ?? []) as {
          combinationKey: string;
          sku?: string;
          skip?: true;
        }[];
        const created: { id: string; sku: string; combinationKey: string; name: string }[] = [];
        const toMake = rows.filter(
          (r) =>
            r.status === 'NEW' &&
            overrides.find((o) => o.combinationKey === r.combinationKey)?.skip !== true,
        );
        const taken = toMake
          .map(
            (r) =>
              overrides.find((o) => o.combinationKey === r.combinationKey)?.sku ??
              r.proposedSku ??
              '',
          )
          .filter((sku) => skuTaken(sku));
        if (taken.length > 0) {
          return bad(
            422,
            'VALIDATION_ERROR',
            'Some proposed SKUs or barcodes are already in use; override them before committing.',
            taken.map((sku) => ({
              field: 'sku',
              code: 'SKU_CONFLICT',
              message: `SKU ${sku} is already used.`,
            })),
          );
        }
        for (const r of toMake) {
          const sku =
            overrides.find((o) => o.combinationKey === r.combinationKey)?.sku ??
            r.proposedSku ??
            '';
          const v = variant(newId(), p.id, sku, r.label, r.ids, {
            mrp: defaults.mrp ?? '0.00',
            sellingPrice: defaults.sellingPrice ?? '0.00',
            sortOrder: p.variants.length,
            inventory: { onHand: 0, reserved: 0, available: 0, lowStockThreshold: null },
          });
          p.variants.push(v);
          created.push({ id: v.id, sku, combinationKey: r.combinationKey, name: r.label });
        }
        refreshListing(p);
        p.audit.updatedAt = tick();
        return HttpResponse.json(
          envelope({
            mode: 'commit',
            created,
            skipped: rows
              .filter((r) => !created.some((c) => c.combinationKey === r.combinationKey))
              .map((r) => ({
                combinationKey: r.combinationKey,
                label: r.label,
                reason: r.status === 'NEW' ? 'SKIPPED' : r.status,
              })),
            warnings: [],
          }),
          { status: 201 },
        );
      }),
    ),
    http.post(`${API}/admin/products/:productId/variants`, async ({ request, params }) =>
      change(request, (body) => {
        const p = find(params.productId);
        if (p === undefined) return notFound();
        const sku = String(body.sku);
        if (skuTaken(sku)) {
          return bad(409, 'DUPLICATE_RESOURCE', 'Some values are already in use.', [
            { field: 'sku', code: 'DUPLICATE_RESOURCE', message: `SKU ${sku} is already used.` },
          ]);
        }
        const ids = body.attributeValueIds as string[];
        const key = [...ids].sort().join('|');
        if (p.variants.some((v) => v.combinationKey === key)) {
          return bad(409, 'DUPLICATE_RESOURCE', 'Combination already exists.', [
            {
              field: 'attributeValueIds',
              code: 'DUPLICATE_COMBINATION',
              message: 'This combination already exists.',
            },
          ]);
        }
        const v = variant(newId(), p.id, sku, ids.map((id) => link(id).value).join(' / '), ids, {
          mrp: String(body.mrp),
          sellingPrice: String(body.sellingPrice),
          inventory: { onHand: 0, reserved: 0, available: 0, lowStockThreshold: null },
        });
        p.variants.push(v);
        refreshListing(p);
        p.audit.updatedAt = tick();
        return HttpResponse.json(envelope({ id: v.id, sku, name: v.name, warnings: [] }), {
          status: 201,
        });
      }),
    ),
    http.patch(`${API}/admin/product-variants/:variantId`, async ({ request, params }) =>
      change(request, (body) => {
        const hit = variantById(params.variantId);
        if (hit === undefined) return notFound('Variant');
        const conflict = stale(hit.v.updatedAt, body.expectedUpdatedAt);
        if (conflict !== null) return conflict;
        if (typeof body.sku === 'string' && skuTaken(body.sku, hit.v.id)) {
          return bad(409, 'DUPLICATE_RESOURCE', 'Some values are already in use.', [
            {
              field: 'sku',
              code: 'DUPLICATE_RESOURCE',
              message: `SKU ${body.sku} is already used.`,
            },
          ]);
        }
        const { lengthMm, widthMm, heightMm, ...rest } = body;
        delete rest.expectedUpdatedAt;
        Object.assign(hit.v, rest);
        hit.v.dimensionsMm = {
          length: lengthMm === undefined ? hit.v.dimensionsMm.length : (lengthMm as number | null),
          width: widthMm === undefined ? hit.v.dimensionsMm.width : (widthMm as number | null),
          height: heightMm === undefined ? hit.v.dimensionsMm.height : (heightMm as number | null),
        };
        hit.v.updatedAt = tick();
        refreshListing(hit.p);
        return HttpResponse.json(envelope(hit.v));
      }),
    ),
    http.delete(`${API}/admin/product-variants/:variantId`, async ({ request, params }) =>
      change(request, () => {
        const hit = variantById(params.variantId);
        if (hit === undefined) return notFound('Variant');
        if (hit.v.isDefault) {
          return bad(
            409,
            'CONFLICT',
            'The default variant of a SIMPLE product cannot be deleted.',
            [
              {
                code: 'DEFAULT_VARIANT',
                message:
                  'The default variant of a SIMPLE product cannot be deleted; archive or delete the product instead.',
              },
            ],
          );
        }
        if (
          hit.p.status === 'ACTIVE' &&
          hit.p.variants.filter((v) => v.id !== hit.v.id && v.status === 'ACTIVE').length === 0
        ) {
          return bad(409, 'CONFLICT', 'Last active variant.', [
            {
              code: 'LAST_ACTIVE_VARIANT',
              message:
                'This is the last ACTIVE variant of an ACTIVE product; set the product INACTIVE first.',
            },
          ]);
        }
        hit.p.variants = hit.p.variants.filter((v) => v.id !== hit.v.id);
        refreshListing(hit.p);
        return HttpResponse.json(envelope({ id: hit.v.id, deleted: true }));
      }),
    ),

    // Images -------------------------------------------------------------------------------------
    http.post(`${API}/admin/media/upload-signature`, async ({ request }) =>
      change(request, (body) => {
        const live = options.media === 'live';
        const folder = `shop/products/${String(body.entityId)}`;
        const leaf = `up${++uuidCounter}`;
        return HttpResponse.json(
          envelope({
            mock: !live,
            cloudName: live ? 'democloud' : 'mock',
            apiKey: live ? '123' : 'mock',
            timestamp: 1_766_000_000,
            signature: live ? 'abc123' : 'mock_abc',
            folder,
            publicId: `${folder}/${leaf}`,
            uploadParams: {
              api_key: live ? '123' : 'mock',
              timestamp: 1_766_000_000,
              signature: 'abc123',
              folder,
              public_id: leaf,
              allowed_formats: 'jpg,png,webp',
            },
            allowedFormats: ['jpg', 'png', 'webp'],
            maxFileSizeBytes: 10 * 1024 * 1024,
            uploadUrl: live
              ? 'https://api.cloudinary.com/v1_1/democloud/image/upload'
              : 'https://example.invalid/mock-cloudinary/image/upload',
            expiresAt: tick(),
          }),
        );
      }),
    ),
    http.post(`${API}/admin/products/:productId/images`, async ({ request, params }) =>
      change(request, (body) => {
        const p = find(params.productId);
        if (p === undefined) return notFound();
        const items = body.images as {
          publicId: string;
          altText: string;
          variantId?: string | null;
          isPrimary?: boolean;
        }[];
        const prefix = `shop/products/${p.id}/`;
        const outside = items.findIndex((i) => !i.publicId.startsWith(prefix));
        if (outside >= 0) {
          return bad(422, 'VALIDATION_ERROR', 'Request validation failed.', [
            {
              field: `images[${outside}].publicId`,
              code: 'PUBLIC_ID_OUTSIDE_FOLDER',
              message: `publicId must be inside "${prefix}".`,
            },
          ]);
        }
        const added = items.map((item, i) => {
          const n = p.images.length + i + 1;
          return {
            ...image(newId(), p.id, n, false),
            publicId: item.publicId,
            altText: item.altText,
            variantId: item.variantId ?? null,
            isPrimary: item.isPrimary === true || (p.images.length === 0 && i === 0),
          };
        });
        if (added.some((a) => a.isPrimary)) for (const img of p.images) img.isPrimary = false;
        p.images.push(...added);
        p.audit.updatedAt = tick();
        return HttpResponse.json(envelope({ images: added }), { status: 201 });
      }),
    ),
    http.put(`${API}/admin/products/:productId/images/order`, async ({ request, params }) =>
      change(request, (body) => {
        const p = find(params.productId);
        if (p === undefined) return notFound();
        const ids = body.imageIds as string[];
        ids.forEach((id, index) => {
          const img = p.images.find((i) => i.id === id);
          if (img !== undefined) img.sortOrder = index;
        });
        return HttpResponse.json(envelope({ images: p.images }));
      }),
    ),
    http.patch(`${API}/admin/products/:productId/images/:imageId`, async ({ request, params }) =>
      change(request, (body) => {
        const p = find(params.productId);
        const img = p?.images.find((i) => i.id === params.imageId);
        if (p === undefined || img === undefined) return notFound('Image');
        if (body.isPrimary === true) for (const other of p.images) other.isPrimary = false;
        Object.assign(img, body);
        return HttpResponse.json(envelope(img));
      }),
    ),
    http.delete(`${API}/admin/products/:productId/images/:imageId`, async ({ request, params }) =>
      change(request, () => {
        const p = find(params.productId);
        const img = p?.images.find((i) => i.id === params.imageId);
        if (p === undefined || img === undefined) return notFound('Image');
        if (p.status === 'ACTIVE' && p.images.length <= 1) {
          return bad(409, 'CONFLICT', 'Last image.', [
            {
              code: 'LAST_IMAGE_OF_ACTIVE_PRODUCT',
              message:
                'An ACTIVE product needs at least one image; add another image or unpublish first.',
            },
          ]);
        }
        p.images = p.images.filter((i) => i.id !== img.id);
        const first = [...p.images].sort((a, b) => a.sortOrder - b.sortOrder)[0];
        if (img.isPrimary && first !== undefined) first.isPrimary = true;
        return HttpResponse.json(envelope({ id: img.id, deleted: true }));
      }),
    ),
  );
  return { products };
}

/**
 * The product pages are not in the app's route tree yet, so tests mount them in a small tree of
 * their own, behind the same guards and inside the application's providers.
 */
export function renderProductPages(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const guarded = (perm: string, children: RouteObject[]): RouteObject => ({
    element: createElement(RequirePermission, { perm }),
    children,
  });
  const routes: RouteObject[] = [
    { path: 'login', element: createElement('h1', null, 'Sign in') },
    {
      Component: RequireStaffAuth,
      children: [
        guarded('products.view', [
          { path: 'products', Component: ProductListPage },
          { path: 'products/:productId', Component: ProductEditPage },
        ]),
        guarded('products.create', [{ path: 'products/new', Component: ProductCreatePage }]),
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
