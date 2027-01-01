/**
 * System settings — shapes of ecommerce-api `modules/settings` (settings.service.ts `SettingDto`,
 * settings.values.ts `KNOWN_SETTING_RULES`). API_DOCUMENTATION.md §4.16.
 *
 * `GET /admin/settings` answers a list of groups (`group` is the key's first part); each row has its
 * own `version` for optimistic locking. Values are typed by `valueType`.
 */
import { z } from 'zod';

export const VALUE_TYPES = ['STRING', 'NUMBER', 'BOOLEAN', 'JSON'] as const;
export type SettingValueType = (typeof VALUE_TYPES)[number];

export type Setting = {
  key: string;
  value: unknown;
  valueType: SettingValueType;
  isPublic: boolean;
  description: string | null;
  version: number;
  updatedAt: string;
};

export type SettingGroup = { group: string; settings: Setting[] };

export type SettingChange = { key: string; value: unknown; version: number };

/** The API masks a value whose key looks secret (lib/redact.ts). */
export const REDACTED = '***REDACTED***';

/** The `tax` group is edited on GST & tax › GST settings (D-57), not here. */
export const TAX_GROUP = 'tax';

const GROUP_LABELS: Record<string, string> = {
  store: 'Store',
  checkout: 'Checkout',
  cart: 'Cart',
  customer: 'Customers',
  shipping: 'Shipping',
  inventory: 'Inventory',
  catalog: 'Catalog',
  recently_viewed: 'Recently viewed',
  reviews: 'Reviews',
  orders: 'Orders',
  reports: 'Reports',
  security: 'Security',
  audit: 'Audit log',
  notifications: 'Notifications',
};

const sentence = (text: string): string => {
  const words = text.replace(/[._]/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const groupLabel = (group: string): string => GROUP_LABELS[group] ?? sentence(group);

/** Sections in the order of the menu above (store first); unknown groups follow by name. */
export function orderSections<T extends { group: string }>(groups: readonly T[]): T[] {
  const order = Object.keys(GROUP_LABELS);
  const rank = (g: string) => {
    const index = order.indexOf(g);
    return index === -1 ? order.length : index;
  };
  return [...groups].sort(
    (a, b) => rank(a.group) - rank(b.group) || a.group.localeCompare(b.group),
  );
}

/** `store.support_email` → "Support email"; known keys get a clearer name. */
const KEY_LABELS: Record<string, string> = {
  'store.name': 'Store name',
  'checkout.reservation_ttl_minutes': 'Stock hold at checkout (minutes)',
  'checkout.max_qty_per_line': 'Max quantity per cart line',
  'checkout.cod_enabled': 'Cash on delivery',
  'checkout.cod_max_order_amount': 'Largest order for cash on delivery (₹)',
  'checkout.online_payment_enabled': 'Online payment',
  'checkout.guest_checkout_enabled': 'Guest checkout',
  'cart.abandon_after_days': 'Mark cart abandoned after (days)',
  'customer.max_addresses_per_customer': 'Max saved addresses per customer',
  'shipping.free_shipping_threshold': 'Free shipping from (₹)',
  'shipping.unserviceable_pincodes': 'No delivery to these pincodes',
  'shipping.cod_blocked_pincodes': 'No cash on delivery to these pincodes',
  'inventory.low_stock_threshold_default': 'Default low-stock level',
  'catalog.page_size_default': 'Products per page',
  'catalog.new_arrival_days': 'New arrival window (days)',
  'catalog.best_seller_window_days': 'Best seller window (days)',
  'recently_viewed.max_items': 'Recently viewed items kept',
  'reviews.moderation_mode': 'Review moderation',
  'orders.customer_cancel_until_status': 'Customers may cancel until status',
  'reports.sync_export_max_rows': 'Max rows for direct export',
  'security.staff_reauth_window_minutes': 'Password re-check window (minutes)',
  'audit.retention_years': 'Keep audit log (years)',
  'notifications.whatsapp_enabled': 'WhatsApp notifications',
};

export function settingLabel(key: string): string {
  const known = KEY_LABELS[key];
  if (known !== undefined) return known;
  const dot = key.indexOf('.');
  return sentence(dot === -1 ? key : key.slice(dot + 1));
}

/** Fixed choices for known keys, shown as a select. */
export const SETTING_CHOICES: Readonly<
  Record<string, readonly { value: string; label: string }[]>
> = {
  'reviews.moderation_mode': [
    { value: 'PRE', label: 'Check before publishing' },
    { value: 'POST', label: 'Publish, then check' },
  ],
};

/** Lists of pincodes: typed as plain text (one per line, or with commas), stored as a JSON list. */
const PINCODE_LISTS: readonly string[] = [
  'shipping.unserviceable_pincodes',
  'shipping.cod_blocked_pincodes',
];
export const isPincodeList = (key: string): boolean => PINCODE_LISTS.includes(key);

const PINCODE_ENTRY = /^[1-9]\d(\d|\d{4})?$/;
const PINCODE_LIST_MAX = 2000;
const pincodesIn = (raw: string): string[] => [
  ...new Set(raw.split(/[\s,;]+/).filter((entry) => entry !== '')),
];

// Form ------------------------------------------------------------------------------------------

/** A form field name for a key: react-hook-form reads dots as nesting. */
export const fieldName = (key: string): string => key.replaceAll('.', ':');

export type SettingFormValue = string | boolean;
export type SettingFormValues = Record<string, SettingFormValue>;

export const isRedacted = (setting: Setting): boolean => setting.value === REDACTED;

/** The value as the form holds it: text for everything but booleans. */
export function toFormValue(setting: Setting): SettingFormValue {
  const { value, valueType } = setting;
  if (valueType === 'BOOLEAN') return value === true;
  if (isPincodeList(setting.key) && Array.isArray(value)) return value.join('\n');
  if (valueType === 'JSON')
    return value === null || value === undefined ? '' : JSON.stringify(value, null, 2);
  if (value === null || value === undefined) return '';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** The typed value for `PATCH /admin/settings`; call only after the schema passed. */
export function fromFormValue(setting: Setting, raw: SettingFormValue): unknown {
  if (isPincodeList(setting.key)) return pincodesIn(String(raw));
  switch (setting.valueType) {
    case 'BOOLEAN':
      return raw === true;
    case 'NUMBER':
      return Number(String(raw).trim());
    case 'JSON':
      return JSON.parse(String(raw)) as unknown;
    default:
      return String(raw);
  }
}

const MONEY = /^\d{1,10}\.\d{2}$/;
const PHONE_IN = /^\+91[6-9]\d{9}$/;

const wholeNumber = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((v) => /^-?\d+$/.test(v) && Number(v) >= min && Number(v) <= max, {
      message: `Enter a whole number from ${min} to ${max}.`,
    });

/** The same rules as the API's `KNOWN_SETTING_RULES`, checked before sending. */
const KNOWN_RULES: Readonly<Record<string, z.ZodType>> = {
  'store.name': z
    .string()
    .trim()
    .min(1, 'Enter the store name.')
    .max(120, 'At most 120 characters.'),
  'store.legal_name': z.string().max(200, 'At most 200 characters.'),
  'store.support_email': z.union([z.literal(''), z.email('Enter a valid email address.')]),
  'store.support_phone': z.union([
    z.literal(''),
    z.string().regex(PHONE_IN, 'Use +91 and 10 digits, e.g. +919876543210.'),
  ]),
  'checkout.reservation_ttl_minutes': wholeNumber(5, 120),
  'checkout.max_qty_per_line': wholeNumber(1, 99),
  'checkout.cod_max_order_amount': z
    .string()
    .trim()
    .regex(MONEY, 'Use an amount with 2 decimals, e.g. 5000.00.'),
  'cart.abandon_after_days': wholeNumber(1, 365),
  'customer.max_addresses_per_customer': wholeNumber(1, 100),
  'shipping.free_shipping_threshold': z
    .string()
    .trim()
    .regex(MONEY, 'Use an amount with 2 decimals, e.g. 999.00.'),
  'inventory.low_stock_threshold_default': wholeNumber(0, 100_000),
  'catalog.page_size_default': wholeNumber(1, 100),
  'catalog.new_arrival_days': wholeNumber(1, 365),
  'catalog.best_seller_window_days': wholeNumber(1, 730),
  'recently_viewed.max_items': wholeNumber(1, 100),
  'reviews.moderation_mode': z.enum(['PRE', 'POST'], 'Choose an option.'),
  'reports.sync_export_max_rows': wholeNumber(1, 100_000),
  'security.staff_reauth_window_minutes': wholeNumber(1, 60),
  'audit.retention_years': wholeNumber(1, 50),
};

const isJsonContainer = (raw: string): boolean => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null;
  } catch {
    return false;
  }
};

const BY_TYPE: Readonly<Record<SettingValueType, z.ZodType>> = {
  STRING: z.string().max(2000, 'At most 2000 characters.'),
  NUMBER: z
    .string()
    .trim()
    .refine((v) => v !== '' && Number.isFinite(Number(v)), { message: 'Enter a number.' }),
  BOOLEAN: z.boolean(),
  JSON: z.string().refine(isJsonContainer, { message: 'Enter valid JSON (an object or a list).' }),
};

const pincodeList = z.string().superRefine((raw, ctx) => {
  const entries = pincodesIn(raw);
  const wrong = entries.filter((entry) => !PINCODE_ENTRY.test(entry));
  if (wrong.length > 0) {
    const shown = wrong.slice(0, 5).join(', ');
    ctx.addIssue({
      code: 'custom',
      message: `Not a pincode: ${shown}${wrong.length > 5 ? ', …' : ''}. Use 6 digits, or the first 2 or 3 digits for a whole area.`,
    });
  } else if (entries.length > PINCODE_LIST_MAX) {
    ctx.addIssue({ code: 'custom', message: `At most ${PINCODE_LIST_MAX} entries.` });
  }
});

/** One schema per section, keyed by `fieldName(key)`; secret (masked) rows are left out. */
export function sectionSchema(settings: readonly Setting[]) {
  const shape: Record<string, z.ZodType> = {};
  for (const setting of settings) {
    if (isRedacted(setting)) continue;
    if (isPincodeList(setting.key)) {
      shape[fieldName(setting.key)] = pincodeList;
      continue;
    }
    const typed = BY_TYPE[setting.valueType];
    const known = KNOWN_RULES[setting.key];
    shape[fieldName(setting.key)] = known === undefined ? typed : typed.pipe(known);
  }
  return z.object(shape);
}
