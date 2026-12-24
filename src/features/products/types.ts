/**
 * Admin products — shapes of ecommerce-api `modules/products` (products.mapper.ts,
 * products.service.ts, variants.service.ts, images.service.ts) and `modules/media`
 * (media.service.ts). API_DOCUMENTATION.md §4.3. Money travels as "1499.00" strings.
 */
import type { Money } from '@/types/api';

export const PRODUCT_STATUSES = ['DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  DRAFT: 'Draft',
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  ARCHIVED: 'Archived',
};

/** products.rules.ts `TRANSITIONS`; the API refuses anything else (`INVALID_STATE_TRANSITION`). */
export const STATUS_TRANSITIONS: Record<ProductStatus, readonly ProductStatus[]> = {
  DRAFT: ['ACTIVE', 'ARCHIVED'],
  ACTIVE: ['INACTIVE', 'ARCHIVED'],
  INACTIVE: ['ACTIVE', 'ARCHIVED'],
  ARCHIVED: ['DRAFT'],
};

export const PRODUCT_TYPES = ['SIMPLE', 'VARIABLE'] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];

export const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  SIMPLE: 'Simple',
  VARIABLE: 'With variants',
};

export const STOCK_FILTERS = ['in_stock', 'low_stock', 'out_of_stock'] as const;
export type StockFilter = (typeof STOCK_FILTERS)[number];
export const STOCK_LABELS: Record<StockFilter, string> = {
  in_stock: 'In stock',
  low_stock: 'Low stock',
  out_of_stock: 'Out of stock',
};

/** `AdminProductListQuery.sort`; the API default is `-createdAt`. */
export const PRODUCT_SORTS = ['-createdAt', 'createdAt', 'name', '-updatedAt', 'price', '-price'];
export type ProductSort = (typeof PRODUCT_SORTS)[number];
export const SORT_LABELS: Record<string, string> = {
  '-createdAt': 'Newest first',
  createdAt: 'Oldest first',
  name: 'Name A–Z',
  '-updatedAt': 'Recently updated',
  price: 'Price low to high',
  '-price': 'Price high to low',
};

/** API page size for products (`PAGE_LIMITS.productListing`, ADMIN_SITEMAP R-20). */
export const PRODUCT_PAGE_SIZE = 30;

export type EntityRef = { id: string; name: string; slug: string };

export type ProductListItem = {
  id: string;
  name: string;
  slug: string;
  productType: ProductType;
  status: ProductStatus;
  category: EntityRef;
  brand: EntityRef | null;
  variantCount: number;
  priceRange: { min: Money | null; max: Money | null };
  totalAvailable: number;
  primaryImageUrl: string | null;
  updatedAt: string;
  updatedBy: string | null;
};

export type ProductListQuery = {
  page: number;
  q?: string;
  status?: ProductStatus;
  productType?: ProductType;
  categoryId?: string;
  brandId?: string;
  stock?: StockFilter;
  sort?: string;
};

export type AttributeLink = {
  attributeId: string;
  attributeCode: string;
  attributeName: string;
  valueId: string;
  value: string;
  slug: string;
};

export type InventorySnapshot = {
  onHand: number;
  reserved: number;
  available: number;
  lowStockThreshold: number | null;
} | null;

export type VariantStatus = 'ACTIVE' | 'INACTIVE';

export type AdminVariant = {
  id: string;
  productId: string;
  sku: string;
  barcode: string | null;
  name: string;
  combinationKey: string;
  isDefault: boolean;
  status: VariantStatus;
  sortOrder: number;
  mrp: Money;
  sellingPrice: Money;
  compareAtPrice: Money | null;
  /** Present only for staff with `products.update` or `reports.view`. */
  costPrice?: Money | null;
  weightGrams: string | null;
  dimensionsMm: { length: number | null; width: number | null; height: number | null };
  attributes: AttributeLink[];
  inventory: InventorySnapshot;
  imageCount: number;
  createdAt: string;
  updatedAt: string;
};

export type ProductImage = {
  id: string;
  publicId: string;
  url: string;
  thumbUrl: string;
  zoomUrl: string;
  altText: string;
  variantId: string | null;
  sortOrder: number;
  isPrimary: boolean;
  mediaType: string;
  width: number | null;
  height: number | null;
  format: string | null;
};

export type Legal = {
  countryOfOrigin: string | null;
  manufacturerName: string | null;
  manufacturerAddress: string | null;
  importerName: string | null;
  importerAddress: string | null;
};

export type AdminProduct = {
  id: string;
  productType: ProductType;
  name: string;
  slug: string;
  status: ProductStatus;
  category: EntityRef;
  brand: EntityRef | null;
  shortDescription: string | null;
  description: string | null;
  careInstructions: string | null;
  searchKeywords: string | null;
  hsnCode: string | null;
  isFeatured: boolean;
  isNewArrival: boolean;
  isBestSellerPinned: boolean;
  publishedAt: string | null;
  priceRange: { min: Money | null; max: Money | null };
  isInStock: boolean;
  rating: { average: string; count: number };
  totalSold: number;
  seo: { title: string | null; description: string | null };
  legal: Legal;
  attributeValues: AttributeLink[];
  collections: EntityRef[];
  variants: AdminVariant[];
  images: ProductImage[];
  /** The rate that applies (product HSN or category assignment); null when none resolves. */
  tax: { hsnCode: string | null; source: string; ratePercent: string } | null;
  audit: {
    createdById: string | null;
    updatedById: string | null;
    createdAt: string;
    updatedAt: string;
  };
};

export type ApiWarning = { code: string; message: string; meta?: Record<string, unknown> };

export type CreatedProduct = {
  id: string;
  productType: ProductType;
  name: string;
  slug: string;
  status: ProductStatus;
  variants: { id: string; sku: string; name: string }[];
  warnings: ApiWarning[];
};

export type DuplicateCheck = {
  field: 'name' | 'slug' | 'sku' | 'barcode';
  value: string;
  normalized: string;
  valid: boolean;
  available: boolean;
  conflict: {
    entity: 'product' | 'product_variant';
    id: string;
    productId?: string;
    productName: string;
    deleted: boolean;
  } | null;
};

// Variant generator ------------------------------------------------------------------------------

export type CombinationStatus = 'NEW' | 'EXISTS' | 'EXISTS_DELETED';

export type PreviewCombination = {
  combinationKey: string;
  label: string;
  values: Record<string, string>;
  status: CombinationStatus;
  existingVariantId?: string;
  existingVariantStatus?: string;
  sku?: string;
  proposedSku?: string;
  skuValid?: boolean;
  skuAvailable?: boolean;
  skuConflict?: { variantId: string; productName: string; deleted: boolean };
  mrp?: Money;
  sellingPrice?: Money;
  skip?: boolean;
};

export type GeneratePreview = {
  mode: 'preview';
  previewToken: string;
  expiresAt: string;
  totalCombinations: number;
  toCreate: number;
  existing: number;
  conflicts: number;
  maxVariantsExceeded: boolean;
  combinations: PreviewCombination[];
};

export type GenerateCommit = {
  mode: 'commit';
  created: { id: string; sku: string; combinationKey: string; name: string }[];
  skipped: { combinationKey: string; label: string; reason: string }[];
  warnings: ApiWarning[];
};

export type GenerateBody = {
  axes: { attributeId: string; valueIds: string[] }[];
  defaults: {
    mrp: Money;
    sellingPrice: Money;
    compareAtPrice?: Money | null;
    costPrice?: Money | null;
    weightGrams?: string | null;
    status: VariantStatus;
    lowStockThreshold?: number;
  };
  skuPattern?: string;
  skuBase?: string;
  overrides?: { combinationKey: string; sku?: string; skip?: true }[];
  previewToken?: string;
};

// Media ------------------------------------------------------------------------------------------

export type UploadSignature = {
  /** True when the server has no image service set up (MEDIA_PROVIDER=mock). */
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

// Lookups (categories, brands, attributes, HSN codes) ---------------------------------------------

export type MasterStatus = 'ACTIVE' | 'INACTIVE';

export type CategoryNode = {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  depth: number;
  status: MasterStatus;
  children: CategoryNode[];
};

export type CategoryOption = { id: string; label: string; name: string; status: MasterStatus };

export type BrandOption = { id: string; name: string; slug: string; status: MasterStatus };

export type AttributeOption = {
  id: string;
  name: string;
  code: string;
  displayType: string;
  isVariantAxis: boolean;
  status: MasterStatus;
};

export type AttributeValueOption = {
  id: string;
  attributeId: string;
  value: string;
  slug: string;
  hexColor: string | null;
  sortOrder: number;
  status: MasterStatus;
};

export type CategoryAttributeRule = {
  attributeId: string;
  attribute: {
    id: string;
    name: string;
    code: string;
    displayType: string;
    isVariantAxis: boolean;
    status: MasterStatus;
  };
  isRequired: boolean;
  isVariantAxisDefault: boolean;
  inheritToChildren: boolean;
  sortOrder: number;
  inheritedFrom: { id: string; name: string } | null;
};

export type HsnOption = {
  id: string;
  hsnCode: string;
  description: string | null;
  defaultTaxRate: { id: string; name: string; ratePercent: string } | null;
};
