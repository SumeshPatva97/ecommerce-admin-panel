import type { StockBlock } from './types';

/** "5 (default)" when the variant follows the global default, else its own number. */
export function thresholdText(
  stock: Pick<StockBlock, 'lowStockThreshold' | 'effectiveThreshold'>,
): string {
  return stock.lowStockThreshold === null
    ? `${stock.effectiveThreshold} (default)`
    : String(stock.lowStockThreshold);
}

/** +3 / −2 / 0, with a real minus sign. */
export function signed(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `−${Math.abs(n)}`;
  return '0';
}

/** A product and variant name on one line. */
export function variantLabel(item: { productName: string; variantName: string }): string {
  return item.variantName === '' ? item.productName : `${item.productName} · ${item.variantName}`;
}

/** A variant's history page; the SKU lets that page show the variant's details. */
export function historyPath(variant: { variantId: string; sku: string }): string {
  return `/inventory/${variant.variantId}/history?sku=${encodeURIComponent(variant.sku)}`;
}
