/**
 * Admin order shapes — ecommerce-api `modules/orders` (orders.mapper.ts `toAdminListItem`,
 * `toAdminDetail`; orders.schemas.ts; lib/orderStateMachine.ts). Money is a 2-dp rupee string,
 * dates are ISO UTC.
 */
import type { Money } from '@/types/api';

export const ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'PAYMENT_FAILED',
  'CONFIRMED',
  'PROCESSING',
  'PACKED',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLATION_REQUESTED',
  'CANCELLED',
  'RETURN_REQUESTED',
  'RETURNED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = [
  'PENDING',
  'AUTHORIZED',
  'CAPTURED',
  'FAILED',
  'CANCELLED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = ['ONLINE', 'COD'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const ORDER_SORTS = ['-placedAt', 'placedAt', '-grandTotal'] as const;
export type OrderSort = (typeof ORDER_SORTS)[number];

/** Targets `POST /admin/orders/:orderId/status` accepts (`ADMIN_STATUS_TARGETS`). */
export const STATUS_TARGETS = [
  'PROCESSING',
  'PACKED',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;
export type StatusTarget = (typeof STATUS_TARGETS)[number];

/** `ADMIN_CANCEL_REASONS`. */
export const CANCEL_REASONS = [
  'OUT_OF_STOCK',
  'CUSTOMER_REQUEST',
  'SUSPECTED_FRAUD',
  'ADDRESS_UNSERVICEABLE',
  'PAYMENT_ISSUE',
  'OTHER',
] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];

export const REFUND_METHODS = ['ORIGINAL_PAYMENT_METHOD', 'BANK_TRANSFER'] as const;
export type CancelRefundMethod = (typeof REFUND_METHODS)[number];

export const ORDER_PAGE_SIZE = 25;

export type OrderListQuery = {
  page: number;
  q?: string;
  /** Comma-separated statuses, as the API takes them. */
  status?: string;
  paymentStatus?: PaymentStatus;
  paymentMethod?: PaymentMethod;
  from?: string;
  to?: string;
  minTotal?: string;
  maxTotal?: string;
  sort?: OrderSort;
};

export type OrderListItem = {
  id: string;
  orderNumber: string;
  customer: { id: string; name: string; email: string };
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  grandTotal: Money;
  itemCount: number;
  placedAt: string;
  shippingCity: string | null;
  shippingStateCode: string | null;
};

type TaxPart = { rate: string; amount: Money };

export type OrderLine = {
  id: string;
  lineNo: number;
  productId: string;
  variantId: string;
  productName: string;
  variantName: string | null;
  sku: string;
  attributes: unknown;
  imageUrl: string | null;
  hsnCode: string | null;
  quantity: number;
  mrp: Money;
  unitPrice: Money;
  promotionDiscount: Money;
  couponDiscount: Money;
  taxableValue: Money;
  tax: {
    ratePercent: string;
    cgst: TaxPart;
    sgst: TaxPart;
    utgst: TaxPart;
    igst: TaxPart;
    taxAmount: Money;
  };
  lineTotal: Money;
  quantityShipped: number;
  quantityCancelled: number;
  quantityRefunded: number;
};

export type OrderTotals = {
  subtotal: Money;
  itemDiscountTotal: Money;
  couponDiscountTotal: Money;
  shippingCharge: Money;
  shippingDiscount: Money;
  codCharge: Money;
  taxableTotal: Money;
  cgstTotal: Money;
  sgstTotal: Money;
  utgstTotal: Money;
  igstTotal: Money;
  taxTotal: Money;
  roundOff: Money;
  grandTotal: Money;
  refundedTotal: Money;
  pricesIncludeTax: boolean;
};

export type ActorType = 'CUSTOMER' | 'STAFF' | 'SYSTEM' | 'WEBHOOK';
type Actor = { type: ActorType; userId: string | null };

export type StatusHistoryEntry = {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus | null;
  note: string | null;
  isCustomerVisible: boolean;
  actor: Actor;
  at: string;
};

export type OrderNote = {
  id: string;
  note: string | null;
  visibility: 'INTERNAL' | 'CUSTOMER';
  actor: Actor;
  at: string;
};

export type OrderPayment = {
  id: string;
  attemptNo: number;
  method: PaymentMethod;
  status: PaymentStatus;
  provider: string | null;
  providerPaymentId: string | null;
  amount: Money;
  amountRefunded: Money;
  capturedAt: string | null;
  failedAt: string | null;
  createdAt: string;
  transactions: {
    type: string;
    status: string | null;
    amount: Money | null;
    providerRef: string | null;
    createdAt: string;
  }[];
};

export type OrderShipment = {
  id: string;
  shipmentNumber: string;
  status: string;
  courier: string | null;
  awb: string | null;
  trackingUrl: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
};

export type InvoiceType = 'TAX_INVOICE' | 'CREDIT_NOTE';

export type OrderInvoice = {
  id: string;
  invoiceNumber: string;
  type: InvoiceType;
  issuedAt: string;
};

export type OrderRefund = {
  id: string;
  refundNumber: string;
  status: string;
  amount: Money;
  method: string;
  createdAt: string;
};

export type AdminOrder = {
  id: string;
  orderNumber: string;
  customer: { id: string; name: string; email: string; phone: string | null };
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  currency: string;
  supplyType: 'INTRA_STATE' | 'INTER_STATE' | null;
  placeOfSupplyStateCode: string | null;
  buyerGstin: string | null;
  buyerLegalName: string | null;
  couponCode: string | null;
  shippingMethod: string | null;
  customerNote: string | null;
  billingAddress: unknown;
  shippingAddress: unknown;
  placedAt: string;
  confirmedAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancellationRequestedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  items: OrderLine[];
  totals: OrderTotals;
  statusHistory: StatusHistoryEntry[];
  notes: OrderNote[];
  payments: OrderPayment[];
  shipments: OrderShipment[];
  invoices: OrderInvoice[];
  refunds: OrderRefund[];
  auditTrail: { entityType: string; entityId: string };
  allowedTransitions: OrderStatus[];
};

/** Answer of cancel and approve (`CancelResult`); the screen reloads the order afterwards. */
export type CancelResult = {
  orderNumber: string;
  previousStatus: OrderStatus;
  status: 'CANCELLED';
  cancelledAt: string;
  stock: { restored: boolean; transactionType: string | null };
  coupon: { code: string | null; redemptionRestored: boolean } | null;
  refund: {
    id: string;
    refundNumber: string;
    status: string;
    amount: Money;
    method: string;
  } | null;
  creditNote: { invoiceNumber: string } | null;
};

export type StatusChangeBody = { status: StatusTarget; note?: string; shipmentId?: string };

export type CancelBody = {
  reasonCode: CancelReason;
  comment: string;
  refund: { initiate: boolean; method?: CancelRefundMethod };
  restock: boolean;
  notifyCustomer: boolean;
};

export type ApproveBody = { comment?: string; refund: { initiate: boolean } };
