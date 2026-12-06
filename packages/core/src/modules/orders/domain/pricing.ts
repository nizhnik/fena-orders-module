import type { Category } from '@fena/contracts';
import { applyBp } from '../../../shared/money.js';

export interface PricingLineInput {
  productId: string;
  productName: string;
  category: Category | null;
  unitPriceMinor: number;
  quantity: number;
}

export interface PricingCoupon {
  code: string;
  discountBp: number;
  category: Category | null;
}

export interface PricedLine extends PricingLineInput {
  subtotalMinor: number;
  discountMinor: number;
  netMinor: number;
  vatMinor: number;
  totalMinor: number;
}

export interface PricedOrder {
  lines: PricedLine[];
  subtotalMinor: number;
  discountMinor: number;
  netMinor: number;
  vatMinor: number;
  totalMinor: number;
}

export function isLineEligible(line: { category: Category | null }, coupon: PricingCoupon): boolean {
  return coupon.category === null || line.category === coupon.category;
}

function priceLine(
  line: PricingLineInput,
  vatRateBp: number,
  coupon: PricingCoupon | null,
): PricedLine {
  const subtotalMinor = line.unitPriceMinor * line.quantity;
  if (!Number.isSafeInteger(subtotalMinor)) {
    throw new RangeError(`line subtotal is not a safe integer: ${subtotalMinor}`);
  }
  const discountMinor =
    coupon && isLineEligible(line, coupon) ? applyBp(subtotalMinor, coupon.discountBp) : 0;
  const netMinor = subtotalMinor - discountMinor;
  const vatMinor = applyBp(netMinor, vatRateBp);
  return { ...line, subtotalMinor, discountMinor, netMinor, vatMinor, totalMinor: netMinor + vatMinor };
}

export function priceOrder(
  lines: PricingLineInput[],
  vatRateBp: number,
  coupon: PricingCoupon | null,
): PricedOrder {
  const priced = lines.map((l) => priceLine(l, vatRateBp, coupon));
  const sum = (f: keyof Omit<PricedLine, keyof PricingLineInput>): number =>
    priced.reduce((acc, l) => acc + l[f], 0);
  return {
    lines: priced,
    subtotalMinor: sum('subtotalMinor'),
    discountMinor: sum('discountMinor'),
    netMinor: sum('netMinor'),
    vatMinor: sum('vatMinor'),
    totalMinor: sum('totalMinor'),
  };
}
