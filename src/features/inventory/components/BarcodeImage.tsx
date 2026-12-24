import { useQuery } from '@tanstack/react-query';

import { Skeleton } from '@/components/ui/Skeleton';

import { getBarcodeSvg, svgDataUrl } from '../api';
import { inventoryKeys } from '../keys';

/**
 * The variant's Code 128 (`GET /admin/product-variants/:variantId/barcode`, `barcodes.view`).
 * It encodes the variant's barcode, or its SKU when it has none.
 */
export function BarcodeImage({ variantId, value }: { variantId: string; value: string }) {
  const svg = useQuery({
    queryKey: inventoryKeys.barcode(variantId),
    queryFn: () => getBarcodeSvg(variantId),
    staleTime: 24 * 60 * 60_000,
  });
  if (svg.isPending) return <Skeleton className="h-20 w-56" />;
  if (svg.isError) return <p className="text-sm text-ink-600">The barcode could not be shown.</p>;
  return (
    <img
      src={svgDataUrl(svg.data)}
      alt={`Barcode ${value}`}
      className="h-20 max-w-full border border-line-200 bg-white p-2"
    />
  );
}
