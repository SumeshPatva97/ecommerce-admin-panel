/**
 * Banners, CMS pages and content blocks — shapes of ecommerce-api `modules/cms` (`cms.service.ts`
 * DTOs, `cms.schemas.ts` bodies). Form schemas check what the API checks, so most mistakes are
 * shown before a request is sent; the API stays the judge.
 */
import { z } from 'zod';

import { isoToLocalInput, localInputToIso } from '@/features/catalog';

import { isSafeHref } from './links';

export type ActiveStatus = 'ACTIVE' | 'INACTIVE';
export type Deleted = { id: string; deleted: true };

// Banners ---------------------------------------------------------------------------------------

/** `BannerPlacement` of the API (prisma enum), with the words the screen uses. */
export const BANNER_PLACEMENTS = [
  { value: 'HOME_HERO', label: 'Home hero' },
  { value: 'HOME_MID', label: 'Home middle' },
  { value: 'HOME_PROMO_STRIP', label: 'Home promo strip' },
  { value: 'ANNOUNCEMENT', label: 'Announcement bar' },
  { value: 'CATEGORY_TOP', label: 'Category top' },
  { value: 'MEGA_MENU', label: 'Mega menu' },
  { value: 'CART', label: 'Cart' },
] as const;
export type BannerPlacement = (typeof BANNER_PLACEMENTS)[number]['value'];
export const placementLabel = (value: string): string =>
  BANNER_PLACEMENTS.find((p) => p.value === value)?.label ?? value;
export const readPlacement = (value: string | undefined): BannerPlacement | undefined =>
  BANNER_PLACEMENTS.find((p) => p.value === value)?.value;

/** Worked out by the API from the active flag and the schedule. */
export const BANNER_STATES = [
  { value: 'LIVE', label: 'Live' },
  { value: 'SCHEDULED', label: 'Scheduled' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'INACTIVE', label: 'Inactive' },
] as const;
export type BannerState = (typeof BANNER_STATES)[number]['value'];
export const readBannerState = (value: string | undefined): BannerState | undefined =>
  BANNER_STATES.find((s) => s.value === value)?.value;

/** `GET /admin/banners[/:bannerId]` (`toAdminBanner`). */
export type Banner = {
  id: string;
  placement: BannerPlacement;
  title: string | null;
  image: { desktopUrl: string | null; mobileUrl: string | null; altText: string | null };
  ctaHref: string | null;
  categoryId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  sortOrder: number;
  status: ActiveStatus;
  state: BannerState;
  createdAt: string;
  updatedAt: string;
};

/** `POST /admin/banners` / `PATCH /admin/banners/:bannerId` (strict: no other keys). */
export type BannerBody = {
  placement?: BannerPlacement;
  title?: string | null;
  desktopImageUrl?: string;
  mobileImageUrl?: string | null;
  altText?: string;
  ctaHref?: string | null;
  categoryId?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  sortOrder?: number;
  status?: ActiveStatus;
};

// Pages -----------------------------------------------------------------------------------------

export type PageStatus = 'DRAFT' | 'PUBLISHED';
export const PAGE_STATUSES = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PUBLISHED', label: 'Published' },
] as const;
export const readPageStatus = (value: string | undefined): PageStatus | undefined =>
  PAGE_STATUSES.find((s) => s.value === value)?.value;

/** Free text in the API (`^[A-Z_]{2,50}$`); these are suggestions. */
export const PAGE_TYPES = ['GENERIC', 'POLICY', 'FAQ', 'SIZE_GUIDE', 'CARE_GUIDE', 'ABOUT'];

/** The slugs the storefront footer links to (CUSTOMER_WEBSITE_LAYOUT §19, storefront pageLinks). */
export const STOREFRONT_PAGE_SLUGS = [
  'about-us',
  'contact-us',
  'faq',
  'shipping-policy',
  'cancellation-refund-policy',
  'privacy-policy',
  'terms-and-conditions',
  'grievance-redressal',
  'size-guide',
  'jewellery-care',
];

/** `GET /admin/cms/pages[/:pageId]` (`toAdminPage`). */
export type CmsPage = {
  id: string;
  slug: string;
  title: string;
  pageType: string;
  status: PageStatus;
  bodyHtml: string;
  seo: { title: string | null; description: string | null };
  version: number;
  deleted: boolean;
  createdAt: string;
  updatedAt: string;
};

export type PageBody = {
  slug?: string;
  title?: string;
  pageType?: string;
  bodyHtml?: string;
  seo?: { title: string | null; description: string | null };
  status?: PageStatus;
};

// Blocks ----------------------------------------------------------------------------------------

/** `CmsBlockType` of the API (prisma enum). */
export const BLOCK_TYPES = [
  'HERO_CAROUSEL',
  'CATEGORY_TILES',
  'COLLECTION_TILES',
  'PRODUCT_RAIL',
  'PROMO_BANNER',
  'PRICE_BANDS',
  'BRAND_STORY',
  'TESTIMONIALS',
  'UGC_GRID',
  'TRUST_BADGES',
  'NEWSLETTER',
  'SIZE_GUIDE',
  'RICH_TEXT',
  'NAV_MENU',
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];
export const blockTypeLabel = (type: string): string =>
  type
    .toLowerCase()
    .split('_')
    .map((word, index) =>
      word === 'ugc' ? 'UGC' : index === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word,
    )
    .join(' ');
export const readBlockType = (value: string | undefined): BlockType | undefined =>
  BLOCK_TYPES.find((t) => t === value);

/** `GET /admin/cms/blocks[/:blockId]` (`toAdminBlock`). `placement` is a free word, e.g. home. */
export type CmsBlock = {
  id: string;
  key: string;
  type: BlockType;
  placement: string;
  content: unknown;
  categoryId: string | null;
  sortOrder: number;
  status: ActiveStatus;
  createdAt: string;
  updatedAt: string;
};

export type BlockBody = {
  key?: string;
  type?: BlockType;
  placement?: string;
  content?: Record<string, unknown>;
  categoryId?: string | null;
  sortOrder?: number;
  status?: ActiveStatus;
};

// Media -----------------------------------------------------------------------------------------

export type CmsMediaPurpose = 'BANNER' | 'CMS';

/** `POST /admin/media/upload-signature` (media.service.ts). */
export type UploadSignature = {
  mock: boolean;
  uploadParams: Record<string, string | number>;
  allowedFormats: string[];
  maxFileSizeBytes: number;
  uploadUrl: string;
};

// Form rules ------------------------------------------------------------------------------------

const CLOUDINARY_HOST = 'res.cloudinary.com';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The API takes banner images from Cloudinary only, over https. */
export function isCloudinaryUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === CLOUDINARY_HOST;
  } catch {
    return false;
  }
}

const text = (max: number) => z.string().trim().max(max, `At most ${max} characters.`);
const sortOrderField = z
  .string()
  .trim()
  .refine((v) => /^\d{1,7}$/.test(v), 'Enter a whole number from 0.')
  .refine((v) => Number(v) <= 1_000_000, 'At most 1000000.');
const cloudinaryField = text(500).refine(
  (v) => v === '' || isCloudinaryUrl(v),
  'Use an https image address on res.cloudinary.com.',
);
const categoryIdField = z
  .string()
  .trim()
  .refine((v) => v === '' || UUID.test(v), 'Choose a category.');
const emptyToNull = (value: string): string | null => (value.trim() === '' ? null : value.trim());

export const bannerSchema = z
  .object({
    placement: z.enum(BANNER_PLACEMENTS.map((p) => p.value)),
    title: text(150),
    desktopImageUrl: cloudinaryField.refine((v) => v !== '', 'Add the desktop image.'),
    mobileImageUrl: cloudinaryField,
    altText: text(200).refine((v) => v !== '', 'Enter the alt text.'),
    ctaHref: text(500).refine(
      (v) => v === '' || isSafeHref(v),
      'Use a site path such as /collections/bridal or an https:// address.',
    ),
    categoryId: categoryIdField,
    /** `datetime-local` values (the browser's time zone). */
    startsAt: z.string(),
    endsAt: z.string(),
    sortOrder: sortOrderField,
    active: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.startsAt !== '' && v.endsAt !== '' && new Date(v.endsAt) <= new Date(v.startsAt)) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Must be after the start.' });
    }
  });
export type BannerValues = z.infer<typeof bannerSchema>;

export function bannerValues(b: Banner | null): BannerValues {
  return {
    placement: b?.placement ?? 'HOME_HERO',
    title: b?.title ?? '',
    desktopImageUrl: b?.image.desktopUrl ?? '',
    mobileImageUrl: b?.image.mobileUrl ?? '',
    altText: b?.image.altText ?? '',
    ctaHref: b?.ctaHref ?? '',
    categoryId: b?.categoryId ?? '',
    startsAt: isoToLocalInput(b?.startsAt ?? null),
    endsAt: isoToLocalInput(b?.endsAt ?? null),
    sortOrder: String(b?.sortOrder ?? 0),
    active: (b?.status ?? 'ACTIVE') === 'ACTIVE',
  };
}

export function bannerBody(v: BannerValues): BannerBody {
  return {
    placement: v.placement,
    title: emptyToNull(v.title),
    desktopImageUrl: v.desktopImageUrl.trim(),
    mobileImageUrl: emptyToNull(v.mobileImageUrl),
    altText: v.altText.trim(),
    ctaHref: emptyToNull(v.ctaHref),
    categoryId: emptyToNull(v.categoryId),
    startsAt: localInputToIso(v.startsAt),
    endsAt: localInputToIso(v.endsAt),
    sortOrder: Number(v.sortOrder),
    status: v.active ? 'ACTIVE' : 'INACTIVE',
  };
}

export const pageSchema = z.object({
  title: z.string().trim().min(2, 'At least 2 characters.').max(200, 'At most 200 characters.'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Enter the address part, e.g. about-us.')
    .max(160, 'At most 160 characters.')
    .refine((v) => SLUG.test(v), 'Use lowercase letters, digits and single hyphens.'),
  pageType: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => /^[A-Z_]{2,50}$/.test(v), 'Use capital letters and underscores, e.g. POLICY.'),
  bodyHtml: z.string().max(500_000, 'The page is too long (at most 500000 characters).'),
  seo: z.object({ title: text(160), description: text(320) }),
  publish: z.boolean(),
});
export type PageValues = z.infer<typeof pageSchema>;

export function pageValues(p: CmsPage | null): PageValues {
  return {
    title: p?.title ?? '',
    slug: p?.slug ?? '',
    pageType: p?.pageType ?? 'GENERIC',
    bodyHtml: p?.bodyHtml ?? '',
    seo: { title: p?.seo.title ?? '', description: p?.seo.description ?? '' },
    publish: p?.status === 'PUBLISHED',
  };
}

/** The body of a save. The status changes only on create; afterwards Publish/Unpublish do it. */
export function pageBody(v: PageValues, creating: boolean): PageBody {
  return {
    title: v.title.trim(),
    slug: v.slug.trim().toLowerCase(),
    pageType: v.pageType.trim().toUpperCase(),
    bodyHtml: v.bodyHtml,
    seo: { title: emptyToNull(v.seo.title), description: emptyToNull(v.seo.description) },
    ...(creating ? { status: v.publish ? 'PUBLISHED' : 'DRAFT' } : {}),
  };
}

/** Reads a JSON object; returns the reason when it is not one. */
export function parseJsonObject(
  value: string,
): { ok: true; value: Record<string, unknown> } | { ok: false; message: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return { ok: false, message: 'This is not valid JSON.' };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, message: 'The content must be a JSON object: { … }.' };
  }
  return { ok: true, value: parsed as Record<string, unknown> };
}

export const blockSchema = z
  .object({
    key: z
      .string()
      .trim()
      .toLowerCase()
      .refine(
        (v) => /^[a-z0-9][a-z0-9_.-]{1,99}$/.test(v),
        'Use 2–100 lowercase letters, digits, ".", "_" or "-".',
      ),
    type: z.enum(BLOCK_TYPES),
    placement: z
      .string()
      .trim()
      .toLowerCase()
      .refine(
        (v) => /^[a-z0-9_-]{2,50}$/.test(v),
        'Use 2–50 lowercase letters, digits, "_" or "-".',
      ),
    categoryId: categoryIdField,
    sortOrder: sortOrderField,
    active: z.boolean(),
    /** Rich-text blocks: a title and the HTML. Other blocks: the content as JSON text. */
    title: text(200),
    html: z.string().max(100_000, 'At most 100000 characters.'),
    json: z.string(),
  })
  .superRefine((v, ctx) => {
    if (v.type === 'RICH_TEXT') return;
    const parsed = parseJsonObject(v.json);
    if (!parsed.ok) ctx.addIssue({ code: 'custom', path: ['json'], message: parsed.message });
  });
export type BlockValues = z.infer<typeof blockSchema>;

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

export function blockValues(b: CmsBlock | null): BlockValues {
  const content = asRecord(b?.content);
  return {
    key: b?.key ?? '',
    type: b?.type ?? 'RICH_TEXT',
    placement: b?.placement ?? 'home',
    categoryId: b?.categoryId ?? '',
    sortOrder: String(b?.sortOrder ?? 0),
    active: (b?.status ?? 'ACTIVE') === 'ACTIVE',
    title: typeof content.title === 'string' ? content.title : '',
    html: typeof content.html === 'string' ? content.html : '',
    json: JSON.stringify(b === null ? { title: '' } : content, null, 2),
  };
}

/**
 * The body of a save. A rich-text block keeps any other keys its content already had (`previous`)
 * and sets `title` and `html`.
 */
export function blockBody(v: BlockValues, previous: unknown): BlockBody {
  let content: Record<string, unknown>;
  if (v.type === 'RICH_TEXT') {
    content = { ...asRecord(previous), title: v.title.trim(), html: v.html };
  } else {
    const parsed = parseJsonObject(v.json);
    content = parsed.ok ? parsed.value : {};
  }
  return {
    key: v.key.trim().toLowerCase(),
    type: v.type,
    placement: v.placement.trim().toLowerCase(),
    content,
    categoryId: emptyToNull(v.categoryId),
    sortOrder: Number(v.sortOrder),
    status: v.active ? 'ACTIVE' : 'INACTIVE',
  };
}
