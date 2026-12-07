import type { ProductDto, QuoteDto } from '@fena/contracts';

/** Display name and unavailability for basket lines, from the catalogue (and quote, when present). */
export function lineLabels(catalogue: ProductDto[] | undefined, quote: QuoteDto | undefined) {
  const productOf = (productId: string) => catalogue?.find((item) => item.id === productId);
  const missing = (productId: string) => catalogue !== undefined && !productOf(productId);
  return {
    productOf,
    nameOf: (productId: string): string =>
      quote?.lines.find((line) => line.productId === productId)?.productName
      ?? productOf(productId)?.name
      ?? (missing(productId) ? `Unavailable product (${productId})` : 'Product'),
    isUnavailable: (productId: string): boolean => {
      const availability = productOf(productId)?.availability;
      return missing(productId) || availability === 'not_priced' || availability === 'out_of_stock';
    },
  };
}
