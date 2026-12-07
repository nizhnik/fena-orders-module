import { describe, expect, it } from 'vitest';
import {
  isLineEligible,
  priceOrder,
  type PricingCoupon,
  type PricingLineInput,
} from './pricing.js';

const line = (over: Partial<PricingLineInput>): PricingLineInput => ({
  productId: 'p1',
  productName: 'Item',
  category: null,
  unitPriceMinor: 1000,
  quantity: 1,
  ...over,
});
const coupon = (over: Partial<PricingCoupon>): PricingCoupon => ({
  code: 'X',
  discountBp: 0,
  category: null,
  ...over,
});

const cases = {
  gb: priceOrder([line({ unitPriceMinor: 1999, quantity: 3 })], 2000, null),
  ie: priceOrder([line({})], 2300, null),
  category: priceOrder(
    [
      line({ productId: 'f', category: 'furniture', unitPriceMinor: 5000, quantity: 2 }),
      line({ productId: 'e', category: 'electronics', unitPriceMinor: 3000 }),
    ],
    2000,
    coupon({ code: 'FURNITURE20', discountBp: 2000, category: 'furniture' }),
  ),
  halfUp: priceOrder(
    [line({ unitPriceMinor: 4 })],
    2000,
    coupon({ discountBp: 1250 }),
  ),
  full: priceOrder(
    [line({ unitPriceMinor: 1234, quantity: 7 })],
    2000,
    coupon({ discountBp: 10_000 }),
  ),
};

describe('priceOrder', () => {
  it('prices a GB order without coupon', () => {
    expect(cases.gb).toMatchObject({
      subtotalMinor: 5997,
      discountMinor: 0,
      netMinor: 5997,
      vatMinor: 1199,
      totalMinor: 7196,
    });
  });

  it('applies IE VAT', () => {
    expect(cases.ie).toMatchObject({ vatMinor: 230, totalMinor: 1230 });
  });

  it('discounts only eligible lines for a category coupon', () => {
    const [furniture, electronics] = cases.category.lines;
    expect(furniture).toMatchObject({ discountMinor: 2000, netMinor: 8000, vatMinor: 1600 });
    expect(electronics).toMatchObject({ discountMinor: 0, netMinor: 3000, vatMinor: 600 });
    expect(cases.category).toMatchObject({
      discountMinor: 2000,
      netMinor: 11000,
      vatMinor: 2200,
      totalMinor: 13200,
    });
  });

  it('rounds discount and VAT half-up', () => {
    expect(cases.halfUp.lines[0]).toMatchObject({ discountMinor: 1, netMinor: 3, vatMinor: 1 });
  });

  it('zeroes everything for a 100% coupon', () => {
    expect(cases.full.lines[0]).toMatchObject({ netMinor: 0, vatMinor: 0, totalMinor: 0 });
    expect(cases.full).toMatchObject({ netMinor: 0, vatMinor: 0, totalMinor: 0 });
  });

  it.each(Object.entries(cases))('order totals equal sums of line fields (%s)', (_n, o) => {
    const sum = (f: 'subtotalMinor' | 'discountMinor' | 'netMinor' | 'vatMinor' | 'totalMinor') =>
      o.lines.reduce((s, l) => s + l[f], 0);
    expect(o.subtotalMinor).toBe(sum('subtotalMinor'));
    expect(o.discountMinor).toBe(sum('discountMinor'));
    expect(o.netMinor).toBe(sum('netMinor'));
    expect(o.vatMinor).toBe(sum('vatMinor'));
    expect(o.totalMinor).toBe(sum('totalMinor'));
  });
});

describe('per-line VAT rounding', () => {
  it('rounds VAT on each line, not on the order net (2 × 0.4 → 0, not round(0.8) = 1)', () => {
    const o = priceOrder([line({ productId: 'a', unitPriceMinor: 2 }), line({ productId: 'b', unitPriceMinor: 2 })], 2000, null);
    expect(o.lines.map((l) => l.vatMinor)).toEqual([0, 0]);
    expect(o).toMatchObject({ netMinor: 4, vatMinor: 0, totalMinor: 4 });
  });
});

describe('isLineEligible', () => {
  it('is true for any line when coupon has no category', () => {
    expect(isLineEligible({ category: null }, coupon({}))).toBe(true);
    expect(isLineEligible({ category: 'furniture' }, coupon({}))).toBe(true);
  });
  it('requires matching category otherwise', () => {
    const c = coupon({ category: 'furniture' });
    expect(isLineEligible({ category: 'furniture' }, c)).toBe(true);
    expect(isLineEligible({ category: 'electronics' }, c)).toBe(false);
    expect(isLineEligible({ category: null }, c)).toBe(false);
  });
});
