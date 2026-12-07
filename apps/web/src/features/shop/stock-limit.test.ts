import { productFixture } from '../../test/fixtures';
import { MAX_QUANTITY } from './basket-store';
import { isStockLimited, maxQuantityFor } from './stock-limit';

describe('maxQuantityFor', () => {
  it('caps in-stock products at the stock level', () => {
    expect(maxQuantityFor({ ...productFixture, inStock: 3 })).toBe(3);
  });
  it('never exceeds the basket maximum', () => {
    expect(maxQuantityFor({ ...productFixture, inStock: 5000 })).toBe(MAX_QUANTITY);
  });
  it('does not cap backorder products or unknown products', () => {
    expect(maxQuantityFor({ ...productFixture, inStock: -2, availability: 'backorder' })).toBe(MAX_QUANTITY);
    expect(maxQuantityFor(undefined)).toBe(MAX_QUANTITY);
  });
});

describe('isStockLimited', () => {
  it('is true only at the stock cap', () => {
    const product = { ...productFixture, inStock: 2 };
    expect(isStockLimited(product, 1)).toBe(false);
    expect(isStockLimited(product, 2)).toBe(true);
    expect(isStockLimited({ ...productFixture, inStock: 500 }, MAX_QUANTITY)).toBe(false);
  });
});
