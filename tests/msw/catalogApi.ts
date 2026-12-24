/**
 * A small in-memory API for the catalog masters (categories, brands, collections, attributes and
 * values), the media signature and the product search of the collection picker. Shapes and rules
 * follow ecommerce-api `modules/{categories,brands,collections,attributes,media}`.
 * `requireCatalogReauthOnce()` makes the next change answer 403 `REAUTH_REQUIRED` until
 * `POST /admin/auth/reauth` succeeds with "right one".
 *
 * `renderCatalog(path)` renders the catalog pages in a local route tree (the real one does not
 * list them yet) inside the application's own providers.
 */
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

import { AppProviders } from '@/app/App';
import type {
  Attribute,
  AttributeValue,
  Brand,
  Category,
  CategoryAttributeRule,
  Collection,
  PickerProduct,
} from '@/features/catalog';
import { RequirePermission, RequireStaffAuth } from '@/routes/guards';
import { AttributeEditPage, AttributesListPage } from '@/routes/pages/catalog/AttributesPages';
import { BrandEditPage, BrandsListPage } from '@/routes/pages/catalog/BrandsPages';
import { CategoriesPage, CategoryEditPage } from '@/routes/pages/catalog/CategoriesPages';
import { CollectionEditPage, CollectionsListPage } from '@/routes/pages/catalog/CollectionsPages';
import { NotFoundPage } from '@/routes/pages/ErrorPages';

import { envelope, errorEnvelope, pageMeta } from './fixtures';
import { API, http, HttpResponse, record, seen, server } from './server';

const at = '2026-12-20T10:00:00.000Z';
const seo = { title: null, description: null };

export const IDS = {
  earrings: '10000000-0000-4000-8000-000000000001',
  jhumkas: '10000000-0000-4000-8000-000000000002',
  studs: '10000000-0000-4000-8000-000000000003',
  bridal: '10000000-0000-4000-8000-000000000004',
  necklaces: '10000000-0000-4000-8000-000000000005',
  oldRings: '10000000-0000-4000-8000-000000000006',
  aurum: '20000000-0000-4000-8000-000000000001',
  oldBrand: '20000000-0000-4000-8000-000000000002',
  bridalEdit: '30000000-0000-4000-8000-000000000001',
  material: '40000000-0000-4000-8000-000000000001',
  colour: '40000000-0000-4000-8000-000000000002',
  size: '40000000-0000-4000-8000-000000000003',
  gold: '50000000-0000-4000-8000-000000000001',
  silver: '50000000-0000-4000-8000-000000000002',
  kundan: '60000000-0000-4000-8000-000000000001',
  pearl: '60000000-0000-4000-8000-000000000002',
  temple: '60000000-0000-4000-8000-000000000003',
};

type CategoryRow = Category & { ownProducts: number };
type RuleRow = {
  categoryId: string;
  attributeId: string;
  isRequired: boolean;
  isVariantAxisDefault: boolean;
  inheritToChildren: boolean;
  sortOrder: number;
};

const category = (
  id: string,
  name: string,
  parentId: string | null,
  depth: number,
  sortOrder: number,
  extra: Partial<CategoryRow> = {},
): CategoryRow => ({
  id,
  parentId,
  name,
  slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  depth,
  description: null,
  image: null,
  bannerImage: null,
  sortOrder,
  status: 'ACTIVE',
  showInMenu: true,
  seo,
  createdAt: at,
  updatedAt: at,
  deletedAt: null,
  ownProducts: 0,
  ...extra,
});

function seedCategories(): CategoryRow[] {
  return [
    category(IDS.earrings, 'Earrings', null, 1, 0),
    category(IDS.jhumkas, 'Jhumkas', IDS.earrings, 2, 0, { ownProducts: 3 }),
    category(IDS.studs, 'Studs', IDS.earrings, 2, 1, { ownProducts: 2 }),
    category(IDS.bridal, 'Bridal jhumkas', IDS.jhumkas, 3, 0, { ownProducts: 1 }),
    category(IDS.necklaces, 'Necklaces', null, 1, 1, { status: 'INACTIVE', showInMenu: false }),
    category(IDS.oldRings, 'Old rings', null, 1, 2, { deletedAt: at }),
  ];
}

const brand = (id: string, name: string, extra: Partial<Brand> = {}): Brand => ({
  id,
  name,
  slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  description: null,
  logo: null,
  isFeatured: false,
  sortOrder: 0,
  status: 'ACTIVE',
  seo,
  productCount: 0,
  createdAt: at,
  updatedAt: at,
  deletedAt: null,
  ...extra,
});

const attribute = (id: string, name: string, extra: Partial<Attribute> = {}): Attribute => ({
  id,
  name,
  code: name.toLowerCase(),
  displayType: 'BUTTON',
  isVariantAxis: false,
  isFilterable: true,
  isVisibleOnPdp: true,
  unit: null,
  sortOrder: 0,
  status: 'ACTIVE',
  createdAt: at,
  updatedAt: at,
  deletedAt: null,
  ...extra,
});

const value = (
  id: string,
  attributeId: string,
  text: string,
  extra: Partial<AttributeValue> = {},
): AttributeValue => ({
  id,
  attributeId,
  value: text,
  slug: text.toLowerCase(),
  hexColor: null,
  swatchImageUrl: null,
  sortOrder: 0,
  status: 'ACTIVE',
  createdAt: at,
  updatedAt: at,
  deletedAt: null,
  ...extra,
});

export const products: PickerProduct[] = [
  {
    id: IDS.kundan,
    name: 'Kundan jhumkas',
    slug: 'kundan-jhumkas',
    status: 'ACTIVE',
    primaryImageUrl: null,
  },
  {
    id: IDS.pearl,
    name: 'Pearl studs',
    slug: 'pearl-studs',
    status: 'ACTIVE',
    primaryImageUrl: null,
  },
  {
    id: IDS.temple,
    name: 'Temple necklace',
    slug: 'temple-necklace',
    status: 'DRAFT',
    primaryImageUrl: null,
  },
];

let reauthNeeded = false;
export function requireCatalogReauthOnce(): void {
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
const duplicate = (field: string, message: string) =>
  fail(409, 'DUPLICATE_RESOURCE', message, [{ field, code: 'DUPLICATE', message }]);
const inUse = (message: string) => fail(409, 'CONFLICT', message, [{ code: 'IN_USE', message }]);
const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const newId = (prefix: string, n: number) =>
  `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;

function paginate<T>(items: T[], url: URL) {
  const page = Number(url.searchParams.get('page') ?? '1');
  const limit = Number(url.searchParams.get('limit') ?? '25');
  return {
    data: items.slice((page - 1) * limit, page * limit),
    meta: pageMeta(page, limit, items.length),
  };
}

function statusMatch(
  row: { status: string; deletedAt: string | null },
  status: string | null,
): boolean {
  if (status === 'DELETED') return row.deletedAt !== null;
  if (row.deletedAt !== null) return false;
  return status === null || row.status === status;
}

/** Registers the handlers with fresh data; returns the data so a test can look at it. */
export function catalogApi() {
  reauthNeeded = false;
  const categories = seedCategories();
  const rules: RuleRow[] = [
    {
      categoryId: IDS.earrings,
      attributeId: IDS.material,
      isRequired: true,
      isVariantAxisDefault: false,
      inheritToChildren: true,
      sortOrder: 0,
    },
  ];
  const brands = [
    brand(IDS.aurum, 'Aurum', { isFeatured: true, productCount: 4 }),
    brand(IDS.oldBrand, 'Old brand', { deletedAt: at }),
  ];
  const collections: (Collection & { productIds: string[] })[] = [
    {
      id: IDS.bridalEdit,
      name: 'The Bridal Edit',
      slug: 'the-bridal-edit',
      description: null,
      heroImage: null,
      isFeatured: true,
      startsAt: null,
      endsAt: null,
      sortOrder: 0,
      status: 'ACTIVE',
      seo,
      productIds: [IDS.kundan, IDS.pearl],
      createdAt: at,
      updatedAt: at,
      deletedAt: null,
    },
  ];
  const attributes = [
    attribute(IDS.material, 'Material'),
    attribute(IDS.colour, 'Colour', { displayType: 'SWATCH', isVariantAxis: true }),
    attribute(IDS.size, 'Size', { isVariantAxis: true, unit: 'mm' }),
  ];
  const values = [
    value(IDS.gold, IDS.colour, 'Gold', { hexColor: '#C9A227' }),
    value(IDS.silver, IDS.colour, 'Silver', { hexColor: '#C0C0C0', sortOrder: 1 }),
  ];
  let counter = 100;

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

  // Categories ----------------------------------------------------------------------------------
  const live = () => categories.filter((c) => c.deletedAt === null);
  const childrenOf = (id: string | null) => live().filter((c) => c.parentId === id);
  const dto = (c: CategoryRow): Category => {
    const { ownProducts, ...rest } = c;
    return { ...rest, productCount: ownProducts, childCount: childrenOf(c.id).length };
  };
  const chain = (c: CategoryRow): CategoryRow[] => {
    const out = [c];
    let parent = categories.find((x) => x.id === c.parentId);
    while (parent !== undefined) {
      out.unshift(parent);
      const next = parent.parentId;
      parent = categories.find((x) => x.id === next);
    }
    return out;
  };
  const sortRows = (a: CategoryRow, b: CategoryRow) =>
    a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
  const tree = (rows: CategoryRow[]) => {
    const ids = new Set(rows.map((r) => r.id));
    type Node = Category & { productCount: number; children: Node[] };
    const build = (row: CategoryRow): Node => {
      const children = rows
        .filter((r) => r.parentId === row.id)
        .sort(sortRows)
        .map(build);
      return {
        ...dto(row),
        productCount: row.ownProducts + children.reduce((n, c) => n + c.productCount, 0),
        children,
      };
    };
    return rows
      .filter((r) => r.parentId === null || !ids.has(r.parentId))
      .sort(sortRows)
      .map(build);
  };
  const effectiveRules = (c: CategoryRow): CategoryAttributeRule[] => {
    const map = new Map<string, CategoryAttributeRule>();
    for (const node of chain(c)) {
      const own = node.id === c.id;
      for (const rule of rules.filter((r) => r.categoryId === node.id)) {
        if (!own && !rule.inheritToChildren) continue;
        const a = attributes.find((x) => x.id === rule.attributeId);
        if (a === undefined) continue;
        map.set(rule.attributeId, {
          attributeId: rule.attributeId,
          attribute: {
            id: a.id,
            name: a.name,
            code: a.code,
            displayType: a.displayType,
            isVariantAxis: a.isVariantAxis,
            status: a.status,
          },
          isRequired: rule.isRequired,
          isVariantAxisDefault: rule.isVariantAxisDefault,
          inheritToChildren: rule.inheritToChildren,
          sortOrder: rule.sortOrder,
          inheritedFrom: own ? null : { id: node.id, name: node.name },
        });
      }
    }
    return [...map.values()].sort((a, b) => a.sortOrder - b.sortOrder);
  };
  const applyCategory = (row: CategoryRow, body: Record<string, unknown>) => {
    const {
      status,
      seo: seoBody,
      ...rest
    } = body as Partial<Category> & {
      seo?: Category['seo'];
    };
    Object.assign(row, rest);
    if (status !== undefined) row.status = status;
    if (seoBody !== undefined) row.seo = { ...row.seo, ...seoBody };
    row.updatedAt = '2026-12-24T10:00:00.000Z';
  };

  // Generic CRUD for brands and collections -----------------------------------------------------
  function masterHandlers<
    T extends {
      id: string;
      name: string;
      slug: string;
      status: string;
      deletedAt: string | null;
      updatedAt: string;
    },
  >(
    path: string,
    entity: string,
    rows: T[],
    make: (body: Record<string, unknown>, id: string) => T,
    canDelete: (row: T) => string | null,
  ) {
    const find = (id: unknown) => rows.find((r) => r.id === id);
    return [
      http.get(`${API}/admin/${path}`, ({ request }) => {
        const url = seen(request);
        const q = url.searchParams.get('q')?.toLowerCase();
        const status = url.searchParams.get('status');
        const items = rows.filter(
          (r) => statusMatch(r, status) && (q === undefined || r.name.toLowerCase().includes(q)),
        );
        const { data, meta } = paginate(items, url);
        return json(data, 200, meta);
      }),
      http.get(`${API}/admin/${path}/:id`, ({ request, params }) => {
        seen(request);
        const row = find(params.id);
        return row === undefined ? notFound(entity) : json(row);
      }),
      http.post(`${API}/admin/${path}`, ({ request }) =>
        change(request, (body) => {
          const name = String(body.name);
          if (
            rows.some((r) => r.deletedAt === null && r.name.toLowerCase() === name.toLowerCase())
          ) {
            return duplicate('name', `${entity} "${name}" already exists.`);
          }
          counter += 1;
          const row = make(body, newId('90000000', counter));
          rows.push(row);
          return json(row, 201);
        }),
      ),
      http.patch(`${API}/admin/${path}/:id`, ({ request, params }) =>
        change(request, (body) => {
          const row = find(params.id);
          if (row === undefined || row.deletedAt !== null) return notFound(entity);
          const { seo: seoBody, ...rest } = body;
          Object.assign(row, rest);
          if (seoBody !== undefined) Object.assign(row, { seo: seoBody });
          row.updatedAt = '2026-12-24T10:00:00.000Z';
          return json(row);
        }),
      ),
      http.delete(`${API}/admin/${path}/:id`, ({ request, params }) =>
        change(request, () => {
          const row = find(params.id);
          if (row === undefined || row.deletedAt !== null) return notFound(entity);
          const blocked = canDelete(row);
          if (blocked !== null) return inUse(blocked);
          row.deletedAt = '2026-12-24T10:00:00.000Z';
          return json({ id: row.id, deleted: true });
        }),
      ),
      http.post(`${API}/admin/${path}/:id/restore`, ({ request, params }) =>
        change(request, () => {
          const row = find(params.id);
          if (row === undefined) return notFound(entity);
          if (row.deletedAt === null) {
            return fail(
              422,
              'INVALID_STATE_TRANSITION',
              `This ${entity.toLowerCase()} is not deleted.`,
            );
          }
          row.deletedAt = null;
          return json(row);
        }),
      ),
    ];
  }

  const findAttribute = (id: unknown) => attributes.find((a) => a.id === id);

  server.use(
    http.post(`${API}/admin/auth/reauth`, async ({ request }) => {
      const body = (await record(request)) as { password?: string };
      if (body.password !== 'right one') {
        return fail(401, 'INVALID_CREDENTIALS', 'Password is incorrect.');
      }
      reauthNeeded = false;
      return json({ reauthenticated: true });
    }),

    // Categories --------------------------------------------------------------------------------
    http.get(`${API}/admin/categories`, ({ request }) => {
      const url = seen(request);
      const status = url.searchParams.get('status');
      if (url.searchParams.get('view') === 'tree') {
        const rows = categories.filter((c) => statusMatch(c, status));
        return json(tree(rows), 200, { view: 'tree', totalItems: rows.length });
      }
      const q = url.searchParams.get('q')?.toLowerCase();
      const rows = categories
        .filter(
          (c) => statusMatch(c, status) && (q === undefined || c.name.toLowerCase().includes(q)),
        )
        .sort(sortRows);
      const { data, meta } = paginate(rows.map(dto), url);
      return json(data, 200, meta);
    }),
    http.post(`${API}/admin/categories/reorder`, ({ request }) =>
      change(request, (body) => {
        const parentId = (body.parentId as string | null) ?? null;
        const ids = body.categoryIds as string[];
        const siblings = childrenOf(parentId);
        if (siblings.length !== ids.length || !siblings.every((s) => ids.includes(s.id))) {
          return fail(
            422,
            'VALIDATION_ERROR',
            'Provide every live sub-category of this parent exactly once.',
            [
              {
                field: 'categoryIds',
                code: 'REORDER_MISMATCH',
                message: 'Provide every live sub-category of this parent exactly once.',
              },
            ],
          );
        }
        ids.forEach((id, index) => {
          const row = categories.find((c) => c.id === id);
          if (row !== undefined) row.sortOrder = index;
        });
        return json({ parentId, categoryIds: ids });
      }),
    ),
    http.get(`${API}/admin/categories/:id`, ({ request, params }) => {
      seen(request);
      const row = categories.find((c) => c.id === params.id);
      if (row === undefined) return notFound('Category');
      return json({ ...dto(row), breadcrumb: chain(row).map((c) => ({ id: c.id, name: c.name })) });
    }),
    http.post(`${API}/admin/categories`, ({ request }) =>
      change(request, (body) => {
        const name = String(body.name);
        const parentId = (body.parentId as string | null | undefined) ?? null;
        const parent = live().find((c) => c.id === parentId);
        if (parentId !== null && parent === undefined) {
          return fail(422, 'VALIDATION_ERROR', 'Parent category not found.', [
            { field: 'parentId', code: 'PARENT_NOT_FOUND', message: 'Parent category not found.' },
          ]);
        }
        if (childrenOf(parentId).some((c) => c.name.toLowerCase() === name.toLowerCase())) {
          return duplicate('name', `Category "${name}" already exists at this level.`);
        }
        const depth = parent === undefined ? 1 : parent.depth + 1;
        if (depth > 3) {
          return fail(422, 'VALIDATION_ERROR', 'Categories can be nested at most 3 levels deep.', [
            {
              field: 'parentId',
              code: 'CATEGORY_DEPTH',
              message: 'Categories can be nested at most 3 levels deep.',
            },
          ]);
        }
        counter += 1;
        const row = category(
          newId('70000000', counter),
          name,
          parentId,
          depth,
          childrenOf(parentId).length,
        );
        applyCategory(row, body);
        row.slug = (body.slug as string | undefined) ?? slugify(name);
        categories.push(row);
        return json(dto(row), 201);
      }),
    ),
    http.patch(`${API}/admin/categories/:id`, ({ request, params }) =>
      change(request, (body) => {
        const row = categories.find((c) => c.id === params.id);
        if (row === undefined || row.deletedAt !== null) return notFound('Category');
        const slug = body.slug as string | undefined;
        if (slug !== undefined && categories.some((c) => c.slug === slug && c.id !== row.id)) {
          return duplicate('slug', `Slug "${slug}" is already used by another category.`);
        }
        applyCategory(row, body);
        const parent = categories.find((c) => c.id === row.parentId);
        row.depth = parent === undefined ? 1 : parent.depth + 1;
        return json(dto(row));
      }),
    ),
    http.delete(`${API}/admin/categories/:id`, ({ request, params }) =>
      change(request, () => {
        const row = categories.find((c) => c.id === params.id);
        if (row === undefined || row.deletedAt !== null) return notFound('Category');
        if (childrenOf(row.id).length > 0) {
          return inUse('This category has sub-categories. Move or delete them first.');
        }
        if (row.ownProducts > 0)
          return inUse('This category still contains products. Move them first.');
        row.deletedAt = '2026-12-24T10:00:00.000Z';
        return json({ id: row.id, deleted: true });
      }),
    ),
    http.post(`${API}/admin/categories/:id/restore`, ({ request, params }) =>
      change(request, () => {
        const row = categories.find((c) => c.id === params.id);
        if (row === undefined) return notFound('Category');
        row.deletedAt = null;
        return json(dto(row));
      }),
    ),
    http.get(`${API}/admin/categories/:id/attributes`, ({ request, params }) => {
      seen(request);
      const row = live().find((c) => c.id === params.id);
      if (row === undefined) return notFound('Category');
      return json({ categoryId: row.id, attributes: effectiveRules(row) });
    }),
    http.put(`${API}/admin/categories/:id/attributes`, ({ request, params }) =>
      change(request, (body) => {
        const row = live().find((c) => c.id === params.id);
        if (row === undefined) return notFound('Category');
        const next = body.attributes as Omit<RuleRow, 'categoryId'>[];
        const details = next.flatMap((rule, index) => {
          const a = findAttribute(rule.attributeId);
          if (a === undefined) {
            return [
              {
                field: `attributes[${index}].attributeId`,
                code: 'ATTRIBUTE_NOT_FOUND',
                message: 'Attribute not found.',
              },
            ];
          }
          if (rule.isVariantAxisDefault && !a.isVariantAxis) {
            return [
              {
                field: `attributes[${index}].isVariantAxisDefault`,
                code: 'NOT_VARIANT_AXIS',
                message: `${a.name} is not a variant axis attribute.`,
              },
            ];
          }
          return [];
        });
        if (details.length > 0) {
          return fail(422, 'VALIDATION_ERROR', 'Some attribute rules are invalid.', details);
        }
        const before = rules.filter((r) => r.categoryId === row.id);
        const wasRequired = new Set(before.filter((r) => r.isRequired).map((r) => r.attributeId));
        for (let i = rules.length - 1; i >= 0; i -= 1) {
          if (rules[i]?.categoryId === row.id) rules.splice(i, 1);
        }
        next.forEach((rule, index) =>
          rules.push({ ...rule, categoryId: row.id, sortOrder: rule.sortOrder ?? index }),
        );
        const affected = subtreeProducts(row.id);
        const warnings = next
          .filter((r) => r.isRequired && !wasRequired.has(r.attributeId) && affected > 0)
          .map((r) => ({
            field: 'attributes',
            code: 'REQUIRED_ATTRIBUTE_ADDED',
            message: `Existing products must set ${findAttribute(r.attributeId)?.name ?? 'this attribute'} before their next publish or update.`,
          }));
        return json({
          categoryId: row.id,
          attributes: effectiveRules(row),
          ...(warnings.length > 0 ? { warnings } : {}),
        });
      }),
    ),

    // Brands and collections --------------------------------------------------------------------
    ...masterHandlers(
      'brands',
      'Brand',
      brands,
      (body, id) =>
        brand(id, String(body.name), {
          ...(body as Partial<Brand>),
          id,
          slug: (body.slug as string | undefined) ?? slugify(String(body.name)),
        }),
      (row) =>
        (row.productCount ?? 0) > 0
          ? 'This brand is used by active products and cannot be deleted.'
          : null,
    ),
    http.put(`${API}/admin/collections/:id/products`, ({ request, params }) =>
      change(request, (body) => {
        const row = collections.find((c) => c.id === params.id);
        if (row === undefined || row.deletedAt !== null) return notFound('Collection');
        const ids = body.productIds as string[];
        row.productIds = [...ids];
        row.productCount = ids.length;
        return json({ collectionId: row.id, productIds: ids, count: ids.length });
      }),
    ),
    ...masterHandlers(
      'collections',
      'Collection',
      collections,
      (body, id) => ({
        ...collections[0]!,
        ...(body as Partial<Collection>),
        id,
        slug: (body.slug as string | undefined) ?? slugify(String(body.name)),
        productIds: [],
        productCount: 0,
        deletedAt: null,
      }),
      (row) =>
        row.productIds.length > 0
          ? 'This collection contains active products. Remove them or deactivate it instead.'
          : null,
    ),
    http.get(`${API}/admin/products`, ({ request }) => {
      const url = seen(request);
      const q = url.searchParams.get('q')?.toLowerCase();
      const collectionId = url.searchParams.get('collectionId');
      const members =
        collectionId === null
          ? null
          : (collections.find((c) => c.id === collectionId)?.productIds ?? []);
      const items = products.filter(
        (p) =>
          (q === undefined || p.name.toLowerCase().includes(q)) &&
          (members === null || members.includes(p.id)),
      );
      const { data, meta } = paginate(items, url);
      return json(data, 200, meta);
    }),

    // Attributes ---------------------------------------------------------------------------------
    http.get(`${API}/admin/attributes`, ({ request }) => {
      const url = seen(request);
      const q = url.searchParams.get('q')?.toLowerCase();
      const status = url.searchParams.get('status');
      const axis = url.searchParams.get('isVariantAxis');
      const filterable = url.searchParams.get('isFilterable');
      const items = attributes
        .filter(
          (a) =>
            statusMatch(a, status) &&
            (q === undefined || `${a.name} ${a.code}`.toLowerCase().includes(q)) &&
            (axis === null || String(a.isVariantAxis) === axis) &&
            (filterable === null || String(a.isFilterable) === filterable),
        )
        .map((a) => ({
          ...a,
          valueCount: values.filter((v) => v.attributeId === a.id && v.deletedAt === null).length,
        }));
      const { data, meta } = paginate(items, url);
      return json(data, 200, meta);
    }),
    http.get(`${API}/admin/attributes/:id`, ({ request, params }) => {
      seen(request);
      const row = findAttribute(params.id);
      return row === undefined ? notFound('Attribute') : json(row);
    }),
    http.post(`${API}/admin/attributes`, ({ request }) =>
      change(request, (body) => {
        const name = String(body.name);
        if (attributes.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
          return duplicate('name', `Attribute "${name}" already exists.`);
        }
        const code =
          (body.code as string | undefined) ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        if (attributes.some((a) => a.code === code)) {
          return duplicate('code', `Code "${code}" is already used.`);
        }
        counter += 1;
        const row = attribute(newId('80000000', counter), name, {
          ...(body as Partial<Attribute>),
          code,
        });
        attributes.push(row);
        return json(row, 201);
      }),
    ),
    http.patch(`${API}/admin/attributes/:id`, ({ request, params }) =>
      change(request, (body) => {
        const row = findAttribute(params.id);
        if (row === undefined || row.deletedAt !== null) return notFound('Attribute');
        if ('code' in body) return fail(422, 'VALIDATION_ERROR', 'Unrecognized key: "code"');
        if (row.isVariantAxis && body.isVariantAxis === false && row.id === IDS.size) {
          return inUse('This attribute is used as a variant axis and cannot stop being one.');
        }
        Object.assign(row, body, { updatedAt: '2026-12-24T10:00:00.000Z' });
        return json(row);
      }),
    ),
    http.delete(`${API}/admin/attributes/:id`, ({ request, params }) =>
      change(request, () => {
        const row = findAttribute(params.id);
        if (row === undefined || row.deletedAt !== null) return notFound('Attribute');
        if (rules.some((r) => r.attributeId === row.id)) {
          return inUse('This attribute is in use and cannot be deleted. Deactivate it instead.');
        }
        row.deletedAt = '2026-12-24T10:00:00.000Z';
        return json({ id: row.id, deleted: true });
      }),
    ),
    http.post(`${API}/admin/attributes/:id/restore`, ({ request, params }) =>
      change(request, () => {
        const row = findAttribute(params.id);
        if (row === undefined) return notFound('Attribute');
        row.deletedAt = null;
        return json(row);
      }),
    ),
    http.get(`${API}/admin/attributes/:id/values`, ({ request, params }) => {
      const url = seen(request);
      if (findAttribute(params.id) === undefined) return notFound('Attribute');
      const items = values
        .filter((v) => v.attributeId === params.id && v.deletedAt === null)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.value.localeCompare(b.value));
      const { data, meta } = paginate(items, url);
      return json(data, 200, meta);
    }),
    http.post(`${API}/admin/attributes/:id/values`, ({ request, params }) =>
      change(request, (body) => {
        const a = findAttribute(params.id);
        if (a === undefined) return notFound('Attribute');
        const text = String(body.value);
        if (
          values.some((v) => v.attributeId === a.id && v.value.toLowerCase() === text.toLowerCase())
        ) {
          return duplicate('value', `Value "${text}" already exists for ${a.name}.`);
        }
        if (a.displayType !== 'SWATCH' && body.hexColor != null) {
          return fail(422, 'VALIDATION_ERROR', 'Only SWATCH attributes can have a colour.', [
            {
              field: 'hexColor',
              code: 'SWATCH_ONLY',
              message: 'Only SWATCH attributes can have a colour.',
            },
          ]);
        }
        counter += 1;
        const row = value(newId('50000000', counter), a.id, text, {
          ...(body as Partial<AttributeValue>),
          slug: (body.slug as string | undefined) ?? slugify(text),
        });
        values.push(row);
        return json(row, 201);
      }),
    ),
    http.patch(`${API}/admin/attributes/:id/values/:valueId`, ({ request, params }) =>
      change(request, (body) => {
        const row = values.find((v) => v.id === params.valueId && v.attributeId === params.id);
        if (row === undefined) return notFound('Attribute value');
        Object.assign(row, body);
        return json(row);
      }),
    ),
    http.delete(`${API}/admin/attributes/:id/values/:valueId`, ({ request, params }) =>
      change(request, () => {
        const row = values.find((v) => v.id === params.valueId && v.attributeId === params.id);
        if (row === undefined) return notFound('Attribute value');
        if (row.id === IDS.gold) {
          return inUse('This value is in use and cannot be deleted. Deactivate it instead.');
        }
        row.deletedAt = '2026-12-24T10:00:00.000Z';
        return json({ id: row.id, deleted: true });
      }),
    ),

    // Media (the API's mock provider: nowhere to upload to) --------------------------------------
    http.post(`${API}/admin/media/upload-signature`, async ({ request }) => {
      const body = (await record(request)) as { purpose?: string };
      return json({
        mock: true,
        cloudName: 'mock',
        apiKey: 'mock',
        timestamp: 1798000000,
        signature: 'mock_abc',
        folder: `dev/${body.purpose === 'BRAND_LOGO' ? 'brands' : 'categories'}`,
        publicId: 'dev/brands/01abc',
        uploadParams: {},
        allowedFormats: ['jpg', 'png', 'webp'],
        maxFileSizeBytes: 5 * 1024 * 1024,
        uploadUrl: 'https://example.invalid/upload',
        expiresAt: '2026-12-24T10:10:00.000Z',
      });
    }),
  );

  function subtreeProducts(id: string): number {
    const row = categories.find((c) => c.id === id);
    if (row === undefined) return 0;
    return row.ownProducts + childrenOf(id).reduce((n, c) => n + subtreeProducts(c.id), 0);
  }

  return { categories, rules, brands, collections, attributes, values };
}

// Rendering ---------------------------------------------------------------------------------------

const guarded = (perm: string, children: RouteObject[]): RouteObject => ({
  element: createElement(RequirePermission, { perm }),
  children,
});

const catalogRoutes: RouteObject[] = [
  { path: 'login', element: createElement('h1', null, 'Sign in') },
  {
    Component: RequireStaffAuth,
    children: [
      guarded('categories.view', [
        { path: 'categories', Component: CategoriesPage },
        { path: 'categories/:categoryId', Component: CategoryEditPage },
      ]),
      guarded('categories.create', [{ path: 'categories/new', Component: CategoryEditPage }]),
      guarded('brands.view', [
        { path: 'brands', Component: BrandsListPage },
        { path: 'brands/:brandId', Component: BrandEditPage },
      ]),
      guarded('brands.create', [{ path: 'brands/new', Component: BrandEditPage }]),
      guarded('collections.view', [
        { path: 'collections', Component: CollectionsListPage },
        { path: 'collections/:collectionId', Component: CollectionEditPage },
      ]),
      guarded('collections.create', [{ path: 'collections/new', Component: CollectionEditPage }]),
      guarded('attributes.view', [
        { path: 'attributes', Component: AttributesListPage },
        { path: 'attributes/:attributeId', Component: AttributeEditPage },
      ]),
      guarded('attributes.create', [{ path: 'attributes/new', Component: AttributeEditPage }]),
      { path: '*', Component: NotFoundPage },
    ],
  },
];

export function renderCatalog(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const router = createMemoryRouter(catalogRoutes, { initialEntries: [path] });
  const view = render(
    createElement(AppProviders, {
      queryClient,
      children: createElement(RouterProvider, { router }),
    }),
  );
  const location = (): string => `${router.state.location.pathname}${router.state.location.search}`;
  return { ...view, router, location, user: userEvent.setup() };
}
