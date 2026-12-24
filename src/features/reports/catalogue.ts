/**
 * The 20 reports of ecommerce-api `reports.registry.ts` and the filters each one reads
 * (`reports.params.ts` plus each report's `run`). Access per report = `reports.view` + its domain
 * permissions (R-14 / OQ-68); export also needs `reports.export`, and the two customer-data
 * reports `customers.export` and a fresh password (R-15).
 */
import { ORDER_STATUS_LABELS, type OrderStatus } from '@/features/orders';

export type FilterKey =
  | 'groupBy'
  | 'compare'
  | 'basis'
  | 'paymentMethod'
  | 'paymentStatus'
  | 'status'
  | 'dateField'
  | 'q'
  | 'stateCode'
  | 'categoryId'
  | 'brandId'
  | 'level'
  | 'sort'
  | 'metric'
  | 'limit'
  | 'depth'
  | 'mode'
  | 'scope'
  | 'method'
  | 'provider'
  | 'reason'
  | 'supplyType'
  | 'rate'
  | 'hsn'
  | 'section'
  | 'includeZero'
  | 'missingCostOnly'
  | 'includeOutOfStock';

export type Option = { value: string; label: string };

export type FilterSpec =
  | { kind: 'select'; label: string; options: Option[]; allLabel?: string }
  | { kind: 'text'; label: string; pattern: RegExp; hint?: string; maxLength: number }
  | { kind: 'checkbox'; label: string; defaultValue: boolean }
  /** Category and brand lists come from the catalogue (only with their view permission). */
  | { kind: 'lookup'; label: string };

export type ReportGroup =
  'Sales' | 'Products' | 'Inventory' | 'Customers' | 'Marketing' | 'GST' | 'Payments';

export const REPORT_GROUPS: ReportGroup[] = [
  'Sales',
  'Products',
  'Inventory',
  'Customers',
  'Marketing',
  'GST',
  'Payments',
];

export type ReportDef = {
  key: string;
  title: string;
  group: ReportGroup;
  summary: string;
  /** Domain permissions on top of `reports.view`. */
  perms: string[];
  /** `required`: a date range is needed; `optional`: last 90 days if none; `none`: current state. */
  dates: 'required' | 'optional' | 'none';
  /** Longest on-screen range in days. */
  maxDays: number;
  /** GST reports also take a return month (`period=YYYY-MM`). */
  monthly?: boolean;
  /** Customer-data export: `customers.export` and re-authentication. */
  customerData?: boolean;
  filters: FilterKey[];
  /** Report-specific choices for shared filters (status, method, …). */
  options?: Partial<Record<FilterKey, Option[]>>;
  /** A bar chart of one column against another, for reports with few rows. */
  chart?: { label: string; category: string; value: string };
};

export const words = (code: string): string =>
  code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ');

const codes = (list: readonly string[]): Option[] =>
  list.map((value) => ({ value, label: words(value) }));

const ORDER_STATUS_OPTIONS: Option[] = (Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map(
  (value) => ({ value, label: ORDER_STATUS_LABELS[value] }),
);
const PAYMENT_STATUSES = [
  'PENDING',
  'AUTHORIZED',
  'CAPTURED',
  'FAILED',
  'CANCELLED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
];
const REFUND_STATUSES = ['REQUESTED', 'APPROVED', 'REJECTED', 'PROCESSING', 'COMPLETED', 'FAILED'];
const ACTIVE_INACTIVE = codes(['ACTIVE', 'INACTIVE']);
const TOP_SIZES: Option[] = ['10', '20', '50', '100'].map((value) => ({ value, label: value }));

/** Shared filter controls; `options` of a report may replace a select's choices. */
export const FILTERS: Record<FilterKey, FilterSpec> = {
  groupBy: {
    kind: 'select',
    label: 'Group by',
    allLabel: 'Automatic',
    options: [
      { value: 'day', label: 'Day' },
      { value: 'week', label: 'Week (Mon–Sun)' },
      { value: 'month', label: 'Month' },
      { value: 'quarter', label: 'Quarter' },
      { value: 'fy', label: 'Financial year' },
      { value: 'year', label: 'Year' },
      { value: 'none', label: 'Whole range' },
    ],
  },
  compare: {
    kind: 'select',
    label: 'Compare with',
    allLabel: 'No comparison',
    options: [
      { value: 'previous_period', label: 'Previous period' },
      { value: 'previous_year', label: 'Same period last year' },
    ],
  },
  basis: {
    kind: 'select',
    label: 'Figures',
    allLabel: 'As sold',
    options: [{ value: 'current', label: 'Without orders cancelled since' }],
  },
  paymentMethod: {
    kind: 'select',
    label: 'Payment method',
    options: [
      { value: 'ONLINE', label: 'Online' },
      { value: 'COD', label: 'Cash on delivery' },
    ],
  },
  paymentStatus: { kind: 'select', label: 'Payment status', options: codes(PAYMENT_STATUSES) },
  status: { kind: 'select', label: 'Status', options: [] },
  dateField: { kind: 'select', label: 'Date of', options: [] },
  q: {
    kind: 'text',
    label: 'Order number or email',
    pattern: /^.{1,254}$/,
    maxLength: 254,
    hint: 'Exact match',
  },
  stateCode: {
    kind: 'text',
    label: 'State code',
    pattern: /^\d{2}$/,
    maxLength: 2,
    hint: 'Two digits, e.g. 29',
  },
  categoryId: { kind: 'lookup', label: 'Category' },
  brandId: { kind: 'lookup', label: 'Brand' },
  level: {
    kind: 'select',
    label: 'Show',
    allLabel: 'Products',
    options: [{ value: 'variant', label: 'Variants' }],
  },
  sort: {
    kind: 'select',
    label: 'Sort by',
    allLabel: 'Units sold',
    options: [{ value: 'revenue_desc', label: 'Net sales' }],
  },
  metric: { kind: 'select', label: 'Rank by', options: [] },
  limit: { kind: 'select', label: 'How many', allLabel: 'Default', options: TOP_SIZES },
  depth: {
    kind: 'select',
    label: 'Category level',
    allLabel: 'Each category',
    options: [
      { value: '1', label: 'Top level' },
      { value: '2', label: 'Second level' },
      { value: '3', label: 'Third level' },
    ],
  },
  mode: {
    kind: 'select',
    label: 'Count',
    allLabel: 'Current status',
    options: [{ value: 'transitions', label: 'Status changes' }],
  },
  scope: {
    kind: 'select',
    label: 'Applies to',
    options: codes(['PRODUCT', 'CATEGORY', 'BRAND', 'COLLECTION']),
  },
  method: { kind: 'select', label: 'Method', options: [] },
  provider: {
    kind: 'text',
    label: 'Provider',
    pattern: /^.{1,30}$/,
    maxLength: 30,
    hint: 'e.g. razorpay',
  },
  reason: {
    kind: 'text',
    label: 'Reason code',
    pattern: /^.{1,40}$/,
    maxLength: 40,
    hint: 'e.g. DAMAGED_ITEM',
  },
  supplyType: {
    kind: 'select',
    label: 'Supply type',
    options: [
      { value: 'INTRA_STATE', label: 'Within the state' },
      { value: 'INTER_STATE', label: 'To another state' },
    ],
  },
  rate: {
    kind: 'text',
    label: 'GST rate (%)',
    pattern: /^\d{1,2}(\.\d{1,2})?$/,
    maxLength: 5,
    hint: 'e.g. 3 or 18',
  },
  hsn: { kind: 'text', label: 'HSN code', pattern: /^\d{4,8}$/, maxLength: 8, hint: '4–8 digits' },
  section: {
    kind: 'select',
    label: 'Section',
    options: [
      { value: 'b2cl', label: 'B2C large' },
      { value: 'b2cs', label: 'B2C small' },
    ],
  },
  includeZero: { kind: 'checkbox', label: 'Include variants with no stock', defaultValue: false },
  missingCostOnly: {
    kind: 'checkbox',
    label: 'Only variants without a cost price',
    defaultValue: false,
  },
  includeOutOfStock: {
    kind: 'checkbox',
    label: 'Include out-of-stock variants',
    defaultValue: true,
  },
};

const PRODUCT_FILTERS: FilterKey[] = ['basis', 'categoryId', 'brandId'];
const GST_FILTERS: FilterKey[] = ['supplyType', 'stateCode', 'rate', 'hsn'];
const gst = (key: string, title: string, summary: string, extra: FilterKey[] = []): ReportDef => ({
  key,
  title,
  group: 'GST',
  summary,
  perms: ['tax.view'],
  dates: 'required',
  maxDays: 366,
  monthly: true,
  filters: [...extra, ...GST_FILTERS],
});

export const REPORTS: ReportDef[] = [
  {
    key: 'sales',
    title: 'Sales summary',
    group: 'Sales',
    summary: 'Gross and net sales, discounts, tax, refunds and AOV by day, week, month or year.',
    perms: [],
    dates: 'required',
    maxDays: 1096,
    filters: ['groupBy', 'compare', 'basis', 'paymentMethod', 'stateCode'],
    chart: { label: 'Net sales', category: 'bucket', value: 'netSales' },
  },
  {
    key: 'orders',
    title: 'Order register',
    group: 'Sales',
    summary: 'Every order in the range with amounts, payment and invoice number.',
    perms: [],
    dates: 'required',
    maxDays: 366,
    filters: ['dateField', 'status', 'paymentStatus', 'paymentMethod', 'stateCode', 'q'],
    options: {
      status: ORDER_STATUS_OPTIONS,
      dateField: [
        { value: 'confirmed', label: 'Confirmed' },
        { value: 'delivered', label: 'Delivered' },
        { value: 'cancelled', label: 'Cancelled' },
      ],
    },
  },
  {
    key: 'order-status',
    title: 'Order status distribution',
    group: 'Sales',
    summary: 'How many orders are in each status, their value and age.',
    perms: [],
    dates: 'required',
    maxDays: 366,
    filters: ['mode', 'status', 'paymentMethod', 'stateCode'],
    options: { status: ORDER_STATUS_OPTIONS },
    chart: { label: 'Orders', category: 'status', value: 'count' },
  },
  {
    key: 'product-sales',
    title: 'Product & variant sales',
    group: 'Products',
    summary: 'Units, sales and refunds per product or variant.',
    perms: [],
    dates: 'required',
    maxDays: 366,
    filters: ['level', 'sort', ...PRODUCT_FILTERS],
  },
  {
    key: 'category-sales',
    title: 'Category sales',
    group: 'Products',
    summary: 'Sales per category at the time of sale.',
    perms: [],
    dates: 'required',
    maxDays: 366,
    filters: ['depth', ...PRODUCT_FILTERS],
    chart: { label: 'Net sales', category: 'categoryPath', value: 'netSales' },
  },
  {
    key: 'brand-sales',
    title: 'Brand sales',
    group: 'Products',
    summary: 'Sales per brand.',
    perms: [],
    dates: 'required',
    maxDays: 366,
    filters: PRODUCT_FILTERS,
    chart: { label: 'Net sales', category: 'brandName', value: 'netSales' },
  },
  {
    key: 'best-sellers',
    title: 'Best sellers',
    group: 'Products',
    summary: 'Top products by net units or net sales (last 90 days unless you pick dates).',
    perms: [],
    dates: 'optional',
    maxDays: 366,
    filters: ['metric', 'limit', ...PRODUCT_FILTERS],
    options: {
      metric: [{ value: 'revenue', label: 'Net sales' }],
    },
    chart: { label: 'Net units', category: 'productName', value: 'netUnits' },
  },
  {
    key: 'inventory-valuation',
    title: 'Inventory valuation',
    group: 'Inventory',
    summary: 'Stock on hand at cost and at selling price, right now.',
    perms: ['inventory.view'],
    dates: 'none',
    maxDays: 0,
    filters: ['status', 'categoryId', 'brandId', 'includeZero', 'missingCostOnly'],
    options: { status: ACTIVE_INACTIVE },
  },
  {
    key: 'low-stock',
    title: 'Low stock',
    group: 'Inventory',
    summary: 'Variants at or below their low-stock level, with days of cover.',
    perms: ['inventory.view'],
    dates: 'none',
    maxDays: 0,
    filters: ['categoryId', 'brandId', 'includeOutOfStock'],
  },
  {
    key: 'customers-new-returning',
    title: 'New & returning customers',
    group: 'Customers',
    summary: 'Sign-ups, new and returning buyers and their revenue over time.',
    perms: ['customers.view'],
    dates: 'required',
    maxDays: 1096,
    customerData: true,
    filters: ['groupBy', 'basis'],
    chart: { label: 'New customers', category: 'bucket', value: 'newCustomers' },
  },
  {
    key: 'top-customers',
    title: 'Top customers',
    group: 'Customers',
    summary: 'Customers with the highest revenue or most orders.',
    perms: ['customers.view'],
    dates: 'required',
    maxDays: 366,
    customerData: true,
    filters: ['metric', 'limit', 'basis', 'stateCode'],
    options: { metric: [{ value: 'orders', label: 'Orders' }] },
  },
  {
    key: 'coupons',
    title: 'Coupon performance',
    group: 'Marketing',
    summary: 'Redemptions, discount given and order value per coupon.',
    perms: [],
    dates: 'required',
    maxDays: 366,
    filters: ['status'],
    options: { status: ACTIVE_INACTIVE },
  },
  {
    key: 'promotions',
    title: 'Promotion performance',
    group: 'Marketing',
    summary: 'Orders, units, discount and sales per promotion.',
    perms: [],
    dates: 'required',
    maxDays: 366,
    filters: ['scope', 'basis'],
  },
  gst(
    'gst-summary',
    'GST summary',
    'Taxable value and CGST, SGST, UTGST and IGST, net of credit notes.',
  ),
  gst('gst-hsn', 'GST HSN summary', 'Quantities, values and tax per HSN code and rate.'),
  gst('gst-b2c', 'GST B2C supplies', 'Sales to consumers, large and small.', ['section']),
  gst('gst-b2b', 'GST B2B supplies', 'Invoices to registered buyers.'),
  gst('gst-credit-notes', 'GST credit notes', 'Credit notes issued against invoices.'),
  {
    key: 'payments',
    title: 'Payments',
    group: 'Payments',
    summary: 'Payment attempts, captures and failures with the success rate.',
    perms: ['payments.view'],
    dates: 'required',
    maxDays: 366,
    filters: ['dateField', 'status', 'method', 'provider'],
    options: {
      status: codes(PAYMENT_STATUSES),
      method: [
        { value: 'ONLINE', label: 'Online' },
        { value: 'COD', label: 'Cash on delivery' },
      ],
      dateField: [{ value: 'captured', label: 'Captured' }],
    },
  },
  {
    key: 'refunds',
    title: 'Refunds',
    group: 'Payments',
    summary: 'Refunds with their status, method, age and time to complete.',
    perms: ['refunds.view'],
    dates: 'required',
    maxDays: 366,
    filters: ['dateField', 'status', 'method', 'reason'],
    options: {
      status: codes(REFUND_STATUSES),
      method: codes(['ORIGINAL_PAYMENT_METHOD', 'BANK_TRANSFER', 'STORE_CREDIT']),
      dateField: [{ value: 'completed', label: 'Completed' }],
    },
  },
];

/** The default choice ("All", or the API's default) of a select filter, per report. */
export function allLabel(def: ReportDef, key: FilterKey): string {
  if (key === 'dateField') {
    if (def.key === 'orders') return 'Placed';
    if (def.key === 'payments') return 'Created';
    return 'Requested';
  }
  if (key === 'metric') return def.key === 'best-sellers' ? 'Net units' : 'Revenue';
  const spec = FILTERS[key];
  return spec.kind === 'select' ? (spec.allLabel ?? 'All') : 'All';
}

export function optionsOf(def: ReportDef, key: FilterKey): Option[] {
  const own = def.options?.[key];
  if (own !== undefined) return own;
  const spec = FILTERS[key];
  return spec.kind === 'select' ? spec.options : [];
}

export function findReport(key: string): ReportDef | undefined {
  return REPORTS.find((def) => def.key === key);
}

/** Every permission the report needs on screen, or for export. */
export function requiredPermissions(def: ReportDef, action: 'view' | 'export'): string[] {
  const keys = ['reports.view', ...def.perms];
  if (action === 'export') {
    keys.push('reports.export');
    if (def.customerData === true) keys.push('customers.export');
  }
  return keys;
}
