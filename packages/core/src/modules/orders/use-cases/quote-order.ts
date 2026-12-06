import type { Currency, LineInput, QuoteDto, QuoteRequest } from '@fena/contracts';
import type { Db, Trx } from '../../../db/database.js';
import type { ProductRow } from '../../../db/types.js';
import type { Config } from '../../../shared/config.js';
import type { Deps } from '../../../shared/deps.js';
import { DomainError } from '../../../shared/errors.js';
import { findProductsByIds } from '../../catalog/catalog.repository.js';
import { activeRedemptionCodes } from '../../coupons/redemptions.js';
import type { CustomerWithCoupons } from '../../customers/customers.repository.js';
import { checkCoupon } from '../domain/coupon-eligibility.js';
import { priceOrder, type PricingCoupon, type PricingLineInput } from '../domain/pricing.js';

const MAX_LINE_QUANTITY = 100;

/** Sums quantities of repeated productIds (first-seen order kept); the merged quantity must stay ≤ 100. */
function mergeLines(lines: LineInput[]): LineInput[] {
  const merged = new Map<string, number>();
  for (const l of lines) merged.set(l.productId, (merged.get(l.productId) ?? 0) + l.quantity);
  return [...merged].map(([productId, quantity]) => {
    if (quantity > MAX_LINE_QUANTITY) {
      throw new DomainError('VALIDATION_FAILED', `Quantity for ${productId} exceeds ${MAX_LINE_QUANTITY}`, {
        productId, quantity,
      });
    }
    return { productId, quantity };
  });
}

const priceIn = (p: ProductRow, currency: Currency): number | null =>
  currency === 'GBP' ? p.price_gbp_minor : p.price_eur_minor;

async function loadPricingLines(db: Db | Trx, lines: LineInput[], currency: Currency): Promise<PricingLineInput[]> {
  const products = new Map((await findProductsByIds(db, lines.map((l) => l.productId))).map((p) => [p.id, p]));
  return lines.map(({ productId, quantity }) => {
    const product = products.get(productId);
    if (!product) throw new DomainError('PRODUCT_NOT_FOUND', 'Product not found', { productId });
    const unitPriceMinor = priceIn(product, currency);
    if (unitPriceMinor === null) {
      throw new DomainError('PRODUCT_NOT_PRICED_IN_CURRENCY', `${product.name} is not sold in ${currency}`, {
        productId, productName: product.name,
      });
    }
    return { productId, productName: product.name, category: product.category, unitPriceMinor, quantity };
  });
}

async function resolveCoupon(
  db: Db | Trx,
  customer: CustomerWithCoupons,
  rawCode: string | undefined,
  lines: PricingLineInput[],
): Promise<PricingCoupon | null> {
  if (rawCode === undefined || rawCode.trim() === '') return null;
  const result = checkCoupon({
    code: rawCode,
    customerCoupons: customer.coupons,
    activeRedemptionCodes: await activeRedemptionCodes(db, customer.id),
    lineCategories: lines.map((l) => l.category),
  });
  if (!result.ok) throw new DomainError(result.code, `Coupon cannot be applied (${result.code})`, { code: rawCode.trim() });
  return result.coupon;
}

/**
 * The single quoting path, shared by quoteOrder and createOrder (which runs it inside its transaction).
 * Returns the coupon code normalized (uppercase), as stored and reserved.
 */
export async function buildQuote(
  db: Db | Trx,
  config: Pick<Config, 'vatRatesBp'>,
  customer: CustomerWithCoupons,
  request: QuoteRequest,
): Promise<QuoteDto> {
  const currency = customer.orderCurrency;
  const vatRateBp = config.vatRatesBp[customer.deliveryCountry];
  const lines = await loadPricingLines(db, mergeLines(request.lines), currency);
  const coupon = await resolveCoupon(db, customer, request.couponCode, lines);
  const priced = priceOrder(lines, vatRateBp, coupon);
  return {
    currency,
    vatRateBp,
    couponCode: coupon?.code ?? null,
    couponBp: coupon?.discountBp ?? null,
    ...priced,
  };
}

export async function quoteOrder(
  deps: Deps,
  input: { customer: CustomerWithCoupons; request: QuoteRequest },
): Promise<QuoteDto> {
  return buildQuote(deps.db, deps.config, input.customer, input.request);
}
