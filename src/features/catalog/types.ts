/**
 * Catalog masters — shapes of ecommerce-api `modules/{categories,brands,collections,attributes}`
 * (the `*.mapper.ts` DTOs) and `catalog-common` (image, SEO, status). API_DOCUMENTATION.md §4.4.
 */
import { z } from 'zod';

export const MASTER_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type MasterStatus = (typeof MASTER_STATUSES)[number];
/** Admin list filter: soft-deleted rows only appear with `DELETED`. */
export type StatusFilter = MasterStatus | 'DELETED';
export const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
  { value: 'DELETED', label: 'Deleted' },
];
export const readStatusFilter = (value: string | null): StatusFilter | undefined =>
  STATUS_FILTERS.find((s) => s.value === value)?.value;

/** Cloudinary asset reference; `publicId` is null for images not stored at Cloudinary. */
export type CatalogImage = { url: string; publicId: string | null };
export type CatalogSeo = { title: string | null; description: string | null };

type Timestamps = { createdAt: string; updatedAt: string; deletedAt: string | null };

// Categories ------------------------------------------------------------------------------------

export const MAX_CATEGORY_DEPTH = 3;

export type Category = Timestamps & {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  /** 1 = top level. */
  depth: number;
  description: string | null;
  image: CatalogImage | null;
  bannerImage: CatalogImage | null;
  sortOrder: number;
  status: MasterStatus;
  showInMenu: boolean;
  seo: CatalogSeo;
  productCount?: number;
  childCount?: number;
};

/** `GET /admin/categories?view=tree`: `productCount` includes every sub-category. */
export type CategoryTreeNode = Category & { productCount: number; children: CategoryTreeNode[] };

/** `GET /admin/categories/:id` — also answers for a deleted category (for restore). */
export type CategoryDetail = Category & { breadcrumb: { id: string; name: string }[] };

export const DISPLAY_TYPES = ['TEXT', 'SWATCH', 'BUTTON', 'DROPDOWN'] as const;
export type DisplayType = (typeof DISPLAY_TYPES)[number];
export const DISPLAY_TYPE_LABELS: Record<DisplayType, string> = {
  TEXT: 'Text',
  SWATCH: 'Swatch (colour)',
  BUTTON: 'Buttons',
  DROPDOWN: 'Dropdown',
};

export type CategoryAttributeRule = {
  attributeId: string;
  attribute: {
    id: string;
    name: string;
    code: string;
    displayType: DisplayType;
    isVariantAxis: boolean;
    status: MasterStatus;
  };
  isRequired: boolean;
  isVariantAxisDefault: boolean;
  inheritToChildren: boolean;
  sortOrder: number;
  /** null = set on this category; otherwise the ancestor it comes from. */
  inheritedFrom: { id: string; name: string } | null;
};

export type CategoryAttributes = {
  categoryId: string;
  attributes: CategoryAttributeRule[];
  warnings?: { field?: string; code?: string; message: string }[];
};

export type CategoryRuleInput = {
  attributeId: string;
  isRequired: boolean;
  isVariantAxisDefault: boolean;
  inheritToChildren: boolean;
  sortOrder?: number;
};

/** A category with its depth, for a select list (tree order, indented by depth). */
export type CategoryOption = {
  id: string;
  name: string;
  depth: number;
  label: string;
  path: string[];
  status: MasterStatus;
};

/** Flattens the tree in display order; `label` is the full path ("Earrings › Jhumkas"). */
export function flattenCategoryTree(
  nodes: readonly CategoryTreeNode[],
  parents: string[] = [],
): CategoryOption[] {
  return nodes.flatMap((node) => {
    const path = [...parents, node.name];
    return [
      {
        id: node.id,
        name: node.name,
        depth: node.depth,
        label: path.join(' › '),
        path,
        status: node.status,
      },
      ...flattenCategoryTree(node.children, path),
    ];
  });
}

/** Ids of a node and everything below it. */
export function subtreeIds(nodes: readonly CategoryTreeNode[], id: string): Set<string> {
  const out = new Set<string>();
  const collect = (node: CategoryTreeNode) => {
    out.add(node.id);
    node.children.forEach(collect);
  };
  const find = (list: readonly CategoryTreeNode[]): boolean =>
    list.some((node) => (node.id === id ? (collect(node), true) : find(node.children)));
  find(nodes);
  return out;
}

/** Levels below the node (0 = no sub-categories). */
export function subtreeHeight(node: CategoryTreeNode): number {
  return node.children.reduce((max, child) => Math.max(max, 1 + subtreeHeight(child)), 0);
}

export function findNode(
  nodes: readonly CategoryTreeNode[],
  id: string,
): CategoryTreeNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findNode(node.children, id);
    if (found !== undefined) return found;
  }
  return undefined;
}

// Brands ----------------------------------------------------------------------------------------

export type Brand = Timestamps & {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logo: CatalogImage | null;
  isFeatured: boolean;
  sortOrder: number;
  status: MasterStatus;
  seo: CatalogSeo;
  productCount?: number;
};

// Collections -----------------------------------------------------------------------------------

export const MAX_COLLECTION_PRODUCTS = 500;

export type Collection = Timestamps & {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  heroImage: CatalogImage | null;
  isFeatured: boolean;
  startsAt: string | null;
  endsAt: string | null;
  sortOrder: number;
  status: MasterStatus;
  seo: CatalogSeo;
  productCount?: number;
  /** Only on `GET /admin/collections/:id`, in manual order. */
  productIds?: string[];
};

/** The few product fields the collection product picker shows (`GET /admin/products`). */
export type PickerProduct = {
  id: string;
  name: string;
  slug: string;
  status: string;
  primaryImageUrl: string | null;
};

// Attributes ------------------------------------------------------------------------------------

export type Attribute = Timestamps & {
  id: string;
  name: string;
  /** Storefront filter key; cannot be changed after creation. */
  code: string;
  displayType: DisplayType;
  isVariantAxis: boolean;
  isFilterable: boolean;
  isVisibleOnPdp: boolean;
  unit: string | null;
  sortOrder: number;
  status: MasterStatus;
  valueCount?: number;
};

export type AttributeValue = Timestamps & {
  id: string;
  attributeId: string;
  value: string;
  slug: string;
  hexColor: string | null;
  swatchImageUrl: string | null;
  sortOrder: number;
  status: MasterStatus;
};

/** Listing query keys an attribute code may not use (attributes.schemas.ts). */
export const RESERVED_ATTRIBUTE_CODES = [
  'page',
  'limit',
  'sort',
  'q',
  'category',
  'brand',
  'collection',
  'availability',
  'attributes',
  'ids',
];

// Media -----------------------------------------------------------------------------------------

export type MediaPurpose = 'BRAND_LOGO' | 'CATEGORY_IMAGE';

/** `POST /admin/media/upload-signature` (media.service.ts). */
export type UploadSignature = {
  mock: boolean;
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  uploadParams: Record<string, string | number>;
  allowedFormats: string[];
  maxFileSizeBytes: number;
  uploadUrl: string;
  expiresAt: string;
};

// Forms -----------------------------------------------------------------------------------------

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PUBLIC_ID = /^[A-Za-z0-9_\-/.]+$/;

const masterName = z
  .string()
  .trim()
  .min(2, 'At least 2 characters.')
  .max(80, 'At most 80 characters.');
const optionalText = (max: number) => z.string().trim().max(max, `At most ${max} characters.`);
export const slugField = z
  .string()
  .trim()
  .toLowerCase()
  .max(160, 'At most 160 characters.')
  .refine((v) => v === '' || SLUG.test(v), 'Use lowercase letters, digits and single hyphens.');
const sortOrder = z
  .string()
  .trim()
  .refine((v) => v === '' || /^\d{1,7}$/.test(v), 'Enter a whole number from 0.')
  .refine((v) => v === '' || Number(v) <= 1_000_000, 'At most 1000000.');
const httpsUrl = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters.`)
    .refine((v) => v === '' || /^https:\/\/\S+$/.test(v), 'Must be an https:// address.');

/** An image as two text fields; both empty = no image. */
export const imageFields = z.object({
  url: httpsUrl(500),
  publicId: z
    .string()
    .trim()
    .max(255, 'At most 255 characters.')
    .refine((v) => v === '' || PUBLIC_ID.test(v), 'Letters, digits and _ - / . only.'),
});
export type ImageValues = z.infer<typeof imageFields>;

/** Image fields that must be filled together (the API stores both). */
function imagePairRule(image: ImageValues, ctx: z.RefinementCtx, path: string): void {
  if (image.url !== '' && image.publicId === '') {
    ctx.addIssue({
      code: 'custom',
      path: [path, 'publicId'],
      message: 'Enter the Cloudinary public id too.',
    });
  }
  if (image.url === '' && image.publicId !== '') {
    ctx.addIssue({ code: 'custom', path: [path, 'url'], message: 'Enter the image address too.' });
  }
}

const seoFields = z.object({ title: optionalText(160), description: optionalText(320) });

const masterBase = {
  name: masterName,
  slug: slugField,
  description: optionalText(5000),
  sortOrder,
  active: z.boolean(),
  seo: seoFields,
};

export const categorySchema = z
  .object({
    ...masterBase,
    parentId: z.string(),
    showInMenu: z.boolean(),
    image: imageFields,
    bannerImage: imageFields,
  })
  .superRefine((v, ctx) => {
    imagePairRule(v.image, ctx, 'image');
    imagePairRule(v.bannerImage, ctx, 'bannerImage');
  });
export type CategoryValues = z.infer<typeof categorySchema>;

export const brandSchema = z
  .object({ ...masterBase, isFeatured: z.boolean(), logo: imageFields })
  .superRefine((v, ctx) => imagePairRule(v.logo, ctx, 'logo'));
export type BrandValues = z.infer<typeof brandSchema>;

export const collectionSchema = z
  .object({
    ...masterBase,
    isFeatured: z.boolean(),
    heroImage: imageFields,
    /** `datetime-local` values (the browser's time zone). */
    startsAt: z.string(),
    endsAt: z.string(),
  })
  .superRefine((v, ctx) => {
    imagePairRule(v.heroImage, ctx, 'heroImage');
    if (v.startsAt !== '' && v.endsAt !== '' && new Date(v.endsAt) <= new Date(v.startsAt)) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Must be after the start.' });
    }
  });
export type CollectionValues = z.infer<typeof collectionSchema>;

export const attributeSchema = z.object({
  name: masterName,
  code: z
    .string()
    .trim()
    .toLowerCase()
    .max(50, 'At most 50 characters.')
    .refine((v) => v === '' || /^[a-z0-9_]+$/.test(v), 'Use lowercase letters, digits and _.')
    .refine((v) => !RESERVED_ATTRIBUTE_CODES.includes(v), 'This code is reserved.'),
  displayType: z.enum(DISPLAY_TYPES),
  isVariantAxis: z.boolean(),
  isFilterable: z.boolean(),
  isVisibleOnPdp: z.boolean(),
  unit: optionalText(20),
  sortOrder,
  active: z.boolean(),
});
export type AttributeValues = z.infer<typeof attributeSchema>;

export const attributeValueSchema = z.object({
  value: z.string().trim().min(1, 'Enter a value.').max(100, 'At most 100 characters.'),
  slug: slugField.refine((v) => v.length <= 120, 'At most 120 characters.'),
  hexColor: z
    .string()
    .trim()
    .refine((v) => v === '' || /^#[0-9A-Fa-f]{6}$/.test(v), 'Use the #RRGGBB format.'),
  swatchImageUrl: httpsUrl(500),
  sortOrder,
  active: z.boolean(),
});
export type AttributeValueValues = z.infer<typeof attributeValueSchema>;

// Form ↔ API ------------------------------------------------------------------------------------

export const imageToValues = (image: CatalogImage | null): ImageValues => ({
  url: image?.url ?? '',
  publicId: image?.publicId ?? '',
});
export const valuesToImage = (v: ImageValues): { url: string; publicId: string } | null =>
  v.url === '' ? null : { url: v.url, publicId: v.publicId };

const orNull = (v: string): string | null => (v === '' ? null : v);
const sortOrNothing = (v: string) => (v === '' ? {} : { sortOrder: Number(v) });
const slugOrNothing = (v: string) => (v === '' ? {} : { slug: v });
const status = (active: boolean): MasterStatus => (active ? 'ACTIVE' : 'INACTIVE');
const seoBody = (seo: { title: string; description: string }) => ({
  title: orNull(seo.title),
  description: orNull(seo.description),
});

export type CategoryBody = {
  name: string;
  slug?: string;
  parentId?: string | null;
  description?: string | null;
  image?: { url: string; publicId: string } | null;
  bannerImage?: { url: string; publicId: string } | null;
  sortOrder?: number;
  status?: MasterStatus;
  showInMenu?: boolean;
  seo?: { title?: string | null; description?: string | null };
};

export function categoryBody(v: CategoryValues): CategoryBody {
  return {
    name: v.name,
    ...slugOrNothing(v.slug),
    parentId: orNull(v.parentId),
    description: orNull(v.description),
    image: valuesToImage(v.image),
    bannerImage: valuesToImage(v.bannerImage),
    ...sortOrNothing(v.sortOrder),
    status: status(v.active),
    showInMenu: v.showInMenu,
    seo: seoBody(v.seo),
  };
}

export function categoryValues(c: Category | null, parentId = ''): CategoryValues {
  return {
    name: c?.name ?? '',
    slug: c?.slug ?? '',
    parentId: c === null ? parentId : (c.parentId ?? ''),
    description: c?.description ?? '',
    sortOrder: c === null ? '' : String(c.sortOrder),
    active: c === null ? true : c.status === 'ACTIVE',
    showInMenu: c?.showInMenu ?? true,
    image: imageToValues(c?.image ?? null),
    bannerImage: imageToValues(c?.bannerImage ?? null),
    seo: { title: c?.seo.title ?? '', description: c?.seo.description ?? '' },
  };
}

export type BrandBody = {
  name: string;
  slug?: string;
  description?: string | null;
  logo?: { url: string; publicId: string } | null;
  isFeatured?: boolean;
  sortOrder?: number;
  status?: MasterStatus;
  seo?: { title?: string | null; description?: string | null };
};

export function brandBody(v: BrandValues): BrandBody {
  return {
    name: v.name,
    ...slugOrNothing(v.slug),
    description: orNull(v.description),
    logo: valuesToImage(v.logo),
    isFeatured: v.isFeatured,
    ...sortOrNothing(v.sortOrder),
    status: status(v.active),
    seo: seoBody(v.seo),
  };
}

export function brandValues(b: Brand | null): BrandValues {
  return {
    name: b?.name ?? '',
    slug: b?.slug ?? '',
    description: b?.description ?? '',
    sortOrder: b === null ? '' : String(b.sortOrder),
    active: b === null ? true : b.status === 'ACTIVE',
    isFeatured: b?.isFeatured ?? false,
    logo: imageToValues(b?.logo ?? null),
    seo: { title: b?.seo.title ?? '', description: b?.seo.description ?? '' },
  };
}

/** ISO time → `datetime-local` value in the browser's time zone. */
export function isoToLocalInput(iso: string | null): string {
  if (iso === null) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

/** `datetime-local` value → ISO time with offset (the API wants an offset), '' → null. */
export function localInputToIso(value: string): string | null {
  if (value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export type CollectionBody = {
  name: string;
  slug?: string;
  description?: string | null;
  heroImage?: { url: string; publicId: string } | null;
  isFeatured?: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
  sortOrder?: number;
  status?: MasterStatus;
  seo?: { title?: string | null; description?: string | null };
};

export function collectionBody(v: CollectionValues): CollectionBody {
  return {
    name: v.name,
    ...slugOrNothing(v.slug),
    description: orNull(v.description),
    heroImage: valuesToImage(v.heroImage),
    isFeatured: v.isFeatured,
    startsAt: localInputToIso(v.startsAt),
    endsAt: localInputToIso(v.endsAt),
    ...sortOrNothing(v.sortOrder),
    status: status(v.active),
    seo: seoBody(v.seo),
  };
}

export function collectionValues(c: Collection | null): CollectionValues {
  return {
    name: c?.name ?? '',
    slug: c?.slug ?? '',
    description: c?.description ?? '',
    sortOrder: c === null ? '' : String(c.sortOrder),
    active: c === null ? true : c.status === 'ACTIVE',
    isFeatured: c?.isFeatured ?? false,
    heroImage: imageToValues(c?.heroImage ?? null),
    startsAt: isoToLocalInput(c?.startsAt ?? null),
    endsAt: isoToLocalInput(c?.endsAt ?? null),
    seo: { title: c?.seo.title ?? '', description: c?.seo.description ?? '' },
  };
}

export type AttributeBody = {
  name: string;
  code?: string;
  displayType?: DisplayType;
  isVariantAxis?: boolean;
  isFilterable?: boolean;
  isVisibleOnPdp?: boolean;
  unit?: string | null;
  sortOrder?: number;
  status?: MasterStatus;
};

/** `code` only on create (it cannot change later). */
export function attributeBody(v: AttributeValues, creating: boolean): AttributeBody {
  return {
    name: v.name,
    ...(creating && v.code !== '' ? { code: v.code } : {}),
    displayType: v.displayType,
    isVariantAxis: v.isVariantAxis,
    isFilterable: v.isFilterable,
    isVisibleOnPdp: v.isVisibleOnPdp,
    unit: orNull(v.unit),
    ...sortOrNothing(v.sortOrder),
    status: status(v.active),
  };
}

export function attributeValues(a: Attribute | null): AttributeValues {
  return {
    name: a?.name ?? '',
    code: a?.code ?? '',
    displayType: a?.displayType ?? 'BUTTON',
    isVariantAxis: a?.isVariantAxis ?? false,
    isFilterable: a?.isFilterable ?? true,
    isVisibleOnPdp: a?.isVisibleOnPdp ?? true,
    unit: a?.unit ?? '',
    sortOrder: a === null ? '' : String(a.sortOrder),
    active: a === null ? true : a.status === 'ACTIVE',
  };
}

export type AttributeValueBody = {
  value: string;
  slug?: string;
  hexColor?: string | null;
  swatchImageUrl?: string | null;
  sortOrder?: number;
  status?: MasterStatus;
};

/** Swatch fields are only sent for a SWATCH attribute (the API refuses them otherwise). */
export function attributeValueBody(v: AttributeValueValues, swatch: boolean): AttributeValueBody {
  return {
    value: v.value,
    ...slugOrNothing(v.slug),
    ...(swatch
      ? { hexColor: orNull(v.hexColor.toUpperCase()), swatchImageUrl: orNull(v.swatchImageUrl) }
      : {}),
    ...sortOrNothing(v.sortOrder),
    status: status(v.active),
  };
}

export function attributeValueValues(v: AttributeValue | null): AttributeValueValues {
  return {
    value: v?.value ?? '',
    slug: v?.slug ?? '',
    hexColor: v?.hexColor ?? '',
    swatchImageUrl: v?.swatchImageUrl ?? '',
    sortOrder: v === null ? '' : String(v.sortOrder),
    active: v === null ? true : v.status === 'ACTIVE',
  };
}
