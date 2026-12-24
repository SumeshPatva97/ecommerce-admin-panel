import { formatINR } from '@/lib/money';
import type { Money } from '@/types/api';

/** "₹1,299", "₹999 – ₹1,499", or "—" when no sellable variant has a price yet. */
export function priceRangeText(range: { min: Money | null; max: Money | null }): string {
  if (range.min === null) return '—';
  if (range.max === null || range.max === range.min) return formatINR(range.min);
  return `${formatINR(range.min)} – ${formatINR(range.max)}`;
}

/** Filter controls of list screens (same look as the staff and audit lists). */
export const filterInputClass =
  'h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

/** The options (attributes) the existing variants are made of, in their order. */
export function axesOf(product: {
  variants: readonly { attributes: readonly { attributeId: string; attributeName: string }[] }[];
}): { attributeId: string; attributeName: string }[] {
  const first = product.variants.find((v) => v.attributes.length > 0);
  return (first?.attributes ?? []).map((a) => ({
    attributeId: a.attributeId,
    attributeName: a.attributeName,
  }));
}
