/**
 * Shapes of `/admin/inventory/*`, `/admin/barcodes/*` and `/admin/product-variants/:id/barcode`
 * as ecommerce-api `modules/inventory` and `modules/barcodes` build them (the source, not the
 * docs, where the two differ).
 */
import type { Money } from '@/types/api';

/** The stock numbers of one variant (`inventoryBlock` in inventory.service.ts). */
export type StockBlock = {
  onHand: number;
  reserved: number;
  available: number;
  /** The variant's own override; null means the global default applies (OQ-47). */
  lowStockThreshold: number | null;
  effectiveThreshold: number;
  isLowStock: boolean;
};

export type VariantStatus = 'ACTIVE' | 'INACTIVE' | string;

/** A row of `GET /admin/inventory`. */
export type InventoryItem = StockBlock & {
  variantId: string;
  sku: string;
  barcode: string | null;
  productId: string;
  productName: string;
  variantName: string;
  status: VariantStatus;
  /** Only when the staff member also has `reports.view`. */
  costPrice?: Money | null;
  stockValue?: Money | null;
  updatedAt: string | null;
};

export const STOCK_FILTERS = ['in_stock', 'low_stock', 'out_of_stock'] as const;
export type StockFilter = (typeof STOCK_FILTERS)[number];
export const STOCK_FILTER_LABELS: Record<StockFilter, string> = {
  in_stock: 'In stock',
  low_stock: 'Low (above zero)',
  out_of_stock: 'Out of stock',
};

export const INVENTORY_SORTS = ['sku', '-sku', 'available', '-available'] as const;
export type InventorySort = (typeof INVENTORY_SORTS)[number];
export const INVENTORY_SORT_LABELS: Record<InventorySort, string> = {
  sku: 'SKU A–Z',
  '-sku': 'SKU Z–A',
  available: 'Available, lowest first',
  '-available': 'Available, highest first',
};

export type InventoryQuery = {
  page?: number;
  limit?: number;
  lowStock?: boolean;
  sku?: string;
  q?: string;
  categoryId?: string;
  brandId?: string;
  stock?: StockFilter;
  sort?: InventorySort;
};

/** A short ledger row inside the lookup answer. */
export type RecentTransaction = {
  id: string;
  type: TransactionType;
  quantity: number;
  onHandAfter: number;
  reservedAfter: number;
  createdAt: string;
};

/** `GET /admin/inventory/lookup?sku=` — exact SKU or barcode. */
export type LookupResult = {
  variantId: string;
  sku: string;
  barcode: string | null;
  productId: string;
  productName: string;
  productStatus: string;
  variantName: string;
  status: VariantStatus;
  imageUrl: string | null;
  inventory: StockBlock;
  recentTransactions: RecentTransaction[];
};

// Movements --------------------------------------------------------------------------------------

export const MOVEMENT_TYPES = [
  'STOCK_IN',
  'STOCK_OUT',
  'ADJUSTMENT_INCREASE',
  'ADJUSTMENT_DECREASE',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const REASON_CODES = [
  'PURCHASE',
  'RETURN_TO_VENDOR',
  'DAMAGED',
  'LOST',
  'FOUND',
  'CYCLE_COUNT',
  'INITIAL_STOCK',
  'OTHER',
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

export const REASON_LABELS: Record<ReasonCode, string> = {
  PURCHASE: 'Purchase',
  RETURN_TO_VENDOR: 'Return to vendor',
  DAMAGED: 'Damaged',
  LOST: 'Lost',
  FOUND: 'Found',
  CYCLE_COUNT: 'Stock count',
  INITIAL_STOCK: 'Opening stock',
  OTHER: 'Other',
};

export const TRANSACTION_TYPES = [
  'STOCK_IN',
  'STOCK_OUT',
  'ADJUSTMENT_INCREASE',
  'ADJUSTMENT_DECREASE',
  'ORDER_DEDUCTION',
  'CANCELLATION_RESTORE',
  'RETURN_RESTORE',
  'RESERVATION',
  'RESERVATION_RELEASE',
] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const TRANSACTION_LABELS: Record<TransactionType, string> = {
  STOCK_IN: 'Stock in',
  STOCK_OUT: 'Stock out',
  ADJUSTMENT_INCREASE: 'Adjustment up',
  ADJUSTMENT_DECREASE: 'Adjustment down',
  ORDER_DEDUCTION: 'Order shipped',
  CANCELLATION_RESTORE: 'Cancellation restock',
  RETURN_RESTORE: 'Return restock',
  RESERVATION: 'Reserved',
  RESERVATION_RELEASE: 'Reservation released',
};

export type MovementItemBody = {
  variantId?: string;
  sku?: string;
  quantity: number;
  unitCost?: Money;
};

/** Body of `POST /admin/inventory/movements` (needs an `Idempotency-Key`). */
export type MovementBody = {
  type: MovementType;
  reasonCode: ReasonCode;
  note?: string;
  reference?: string;
  items: MovementItemBody[];
};

export type LowStockCrossing = { variantId: string; available: number; threshold: number };

export type MovementResult = {
  movementGroupId: string;
  type: MovementType;
  reasonCode: ReasonCode;
  reference: string | null;
  transactions: {
    id: string;
    variantId: string;
    sku: string;
    quantity: number;
    onHandBefore: number;
    onHandAfter: number;
    reservedAfter: number;
    availableAfter: number;
  }[];
  lowStock: LowStockCrossing[];
  createdAt: string;
  createdBy: { id: string; name: string | null } | null;
};

/** A row of `GET /admin/inventory/:variantId/transactions`. */
export type Transaction = {
  id: string;
  type: TransactionType;
  /** Signed: on-hand change, or the reserved change when on hand did not move. */
  quantity: number;
  onHandDelta: number;
  reservedDelta: number;
  onHandAfter: number;
  reservedAfter: number;
  reasonCode: ReasonCode | null;
  note: string | null;
  reference: string | null;
  unitCost: Money | null;
  movementGroupId: string | null;
  orderNumber: string | null;
  createdAt: string;
  createdBy: 'SYSTEM' | { id: string; name: string | null };
};

export type TransactionsQuery = {
  page?: number;
  limit?: number;
  type?: TransactionType;
  from?: string;
  to?: string;
  actorId?: string;
};

/** Answer of `PATCH /admin/inventory/:variantId`. */
export type ThresholdResult = StockBlock & { variantId: string; sku: string; updatedAt: string };

// Barcodes & labels ------------------------------------------------------------------------------

export const LABEL_LAYOUTS = ['THERMAL_50x25', 'A4_SHEET_65'] as const;
export type LabelLayout = (typeof LABEL_LAYOUTS)[number];
export const LABEL_LAYOUT_LABELS: Record<LabelLayout, string> = {
  THERMAL_50x25: 'Thermal roll, 50 × 25 mm',
  A4_SHEET_65: 'A4 sheet, 65 labels (38.1 × 21.2 mm)',
};

export const LABEL_FIELD_KEYS = [
  'productName',
  'variantName',
  'sku',
  'mrp',
  'sellingPrice',
  'brandName',
] as const;
export type LabelFieldKey = (typeof LABEL_FIELD_KEYS)[number];
export type LabelFields = Record<LabelFieldKey, boolean>;
export const LABEL_FIELD_LABELS: Record<LabelFieldKey, string> = {
  productName: 'Product name',
  variantName: 'Variant name',
  sku: 'SKU text',
  mrp: 'MRP',
  sellingPrice: 'Selling price',
  brandName: 'Brand',
};
/** `DEFAULT_FIELDS` in barcodes.service.ts. */
export const DEFAULT_LABEL_FIELDS: LabelFields = {
  productName: true,
  variantName: true,
  sku: true,
  mrp: true,
  sellingPrice: false,
  brandName: false,
};

export type LabelItem =
  | { variantId: string; copies: number }
  | { productId: string; allVariants: true; copiesEach: number };

export type LabelsBody = {
  layout: LabelLayout;
  items: LabelItem[];
  fields: LabelFields;
  /** A4 sheet only: the first free position (1–65). */
  startPosition?: number;
};

export type LabelWarning = {
  variantId: string;
  code: 'BARCODE_ASSIGNED_FROM_SKU' | 'BARCODE_MAY_NOT_FIT' | string;
  message: string;
};

/** Answer of `POST /admin/barcodes/preview`. */
export type LabelPreview = {
  layout: LabelLayout;
  labelSizeMm: { width: number; height: number };
  totalLabels: number;
  labels: {
    variantId: string;
    sku: string;
    copies: number;
    encodedValue: string;
    symbology: string;
    lines: string[];
    caption: string | null;
    svg: string;
  }[];
  warnings: LabelWarning[];
};

/** API limits (barcodes.schemas.ts, barcodes.service.ts `MAX_LABELS_PER_REQUEST`). */
export const MAX_LABEL_ITEMS = 200;
export const MAX_LABELS_PER_JOB = 500;
export const MAX_COPIES = 500;
export const MAX_MOVEMENT_ITEMS = 500;
