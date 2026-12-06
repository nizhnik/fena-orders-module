import { describe, expect, it } from 'vitest';
import { COUPON_ERROR_CODES, ErrorCode, isCouponErrorCode } from './errors.js';

describe('coupon error codes', () => {
  it('lists every COUPON_ error code', () => {
    const expected = ErrorCode.options.filter((code) => code.startsWith('COUPON_'));
    expect([...COUPON_ERROR_CODES].sort()).toEqual([...expected].sort());
  });

  it('recognises coupon codes only', () => {
    expect(isCouponErrorCode('COUPON_EXPIRED')).toBe(true);
    expect(isCouponErrorCode('OUT_OF_STOCK')).toBe(false);
    expect(isCouponErrorCode('NETWORK')).toBe(false);
  });
});
