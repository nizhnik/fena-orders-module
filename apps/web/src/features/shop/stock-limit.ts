import type { ProductDto } from '@fena/contracts';
import { MAX_QUANTITY } from './basket-store';

/**
 * Most units the basket offers for a product: the catalogue's stock for in-stock products,
 * otherwise the basket maximum (backorder, or unknown). Placing the order re-checks stock on the server.
 */
export function maxQuantityFor(product: ProductDto | undefined): number {
  if (product?.availability !== 'in_stock') return MAX_QUANTITY;
  return Math.max(1, Math.min(MAX_QUANTITY, product.inStock));
}

/** True when the line is held back by stock rather than by the basket maximum. */
export const isStockLimited = (product: ProductDto | undefined, quantity: number): boolean =>
  product?.availability === 'in_stock' && quantity >= maxQuantityFor(product) && maxQuantityFor(product) < MAX_QUANTITY;
