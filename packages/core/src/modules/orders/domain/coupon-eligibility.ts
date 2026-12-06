import type { Category } from '@fena/contracts';
import type { PricingCoupon } from './pricing.js';

export interface CustomerCoupon {
  code: string;
  expired: boolean;
  discountBp: number;
  category: Category | null;
}

export type CouponCheck =
  | { ok: true; coupon: PricingCoupon }
  | { ok: false; code: 'COUPON_NOT_FOUND' | 'COUPON_EXPIRED' | 'COUPON_NOT_APPLICABLE' | 'COUPON_ALREADY_USED' };

export function normalizeCouponCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function checkCoupon(input: {
  code: string;
  customerCoupons: CustomerCoupon[];
  activeRedemptionCodes: string[];
  lineCategories: (Category | null)[];
}): CouponCheck {
  const code = normalizeCouponCode(input.code);
  const found = input.customerCoupons.find((c) => normalizeCouponCode(c.code) === code);
  if (!found) return { ok: false, code: 'COUPON_NOT_FOUND' };
  if (found.expired) return { ok: false, code: 'COUPON_EXPIRED' };
  if (input.activeRedemptionCodes.some((c) => normalizeCouponCode(c) === code)) {
    return { ok: false, code: 'COUPON_ALREADY_USED' };
  }
  const applicable =
    found.category === null || input.lineCategories.some((c) => c === found.category);
  if (!applicable) return { ok: false, code: 'COUPON_NOT_APPLICABLE' };
  return {
    ok: true,
    coupon: { code, discountBp: found.discountBp, category: found.category },
  };
}
