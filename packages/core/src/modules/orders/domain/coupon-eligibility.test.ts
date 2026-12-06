import { describe, expect, it } from 'vitest';
import { checkCoupon, normalizeCouponCode, type CustomerCoupon } from './coupon-eligibility.js';

const coupon = (over: Partial<CustomerCoupon>): CustomerCoupon => ({
  code: 'WELCOME10', expired: false, discountBp: 1000, category: null, ...over,
});
const base = { activeRedemptionCodes: [], lineCategories: ['electronics' as const, null] };

describe('normalizeCouponCode', () => {
  it('trims and uppercases', () => expect(normalizeCouponCode(' welcome10 ')).toBe('WELCOME10'));
});

describe('checkCoupon', () => {
  it('not found', () => {
    expect(checkCoupon({ ...base, code: 'NOPE', customerCoupons: [coupon({})] }))
      .toEqual({ ok: false, code: 'COUPON_NOT_FOUND' });
  });
  it('expired', () => {
    expect(checkCoupon({ ...base, code: 'welcome10', customerCoupons: [coupon({ expired: true })] }))
      .toEqual({ ok: false, code: 'COUPON_EXPIRED' });
  });
  it('already used', () => {
    expect(checkCoupon({ ...base, code: 'WELCOME10', customerCoupons: [coupon({})], activeRedemptionCodes: ['WELCOME10'] }))
      .toEqual({ ok: false, code: 'COUPON_ALREADY_USED' });
  });
  it('expired takes precedence over already used', () => {
    expect(checkCoupon({ ...base, code: 'WELCOME10', customerCoupons: [coupon({ expired: true })], activeRedemptionCodes: ['WELCOME10'] }))
      .toEqual({ ok: false, code: 'COUPON_EXPIRED' });
  });
  it('not applicable when no line matches category', () => {
    expect(checkCoupon({ ...base, code: 'WELCOME10', customerCoupons: [coupon({ category: 'furniture' })] }))
      .toEqual({ ok: false, code: 'COUPON_NOT_APPLICABLE' });
  });
  it('ok for category coupon with a matching line', () => {
    const r = checkCoupon({ ...base, code: ' welcome10', customerCoupons: [coupon({ category: 'electronics' })] });
    expect(r).toEqual({ ok: true, coupon: { code: 'WELCOME10', discountBp: 1000, category: 'electronics' } });
  });
  it('ok for null-category coupon with any lines', () => {
    expect(checkCoupon({ ...base, code: 'WELCOME10', customerCoupons: [coupon({})] }).ok).toBe(true);
  });
});
