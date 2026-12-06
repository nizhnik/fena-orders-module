import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, startTestDb, type TestDb } from '../../../../test/db.js';
import { createTestDeps } from '../../../../test/deps.js';
import { createCustomer, createProduct } from '../../../../test/factories.js';
import type { Deps } from '../../../shared/deps.js';
import { findCustomerById, type CustomerWithCoupons } from '../../customers/customers.repository.js';
import { priceOrder } from '../domain/pricing.js';
import { quoteOrder } from './quote-order.js';

let testDb: TestDb;
let deps: Deps & { boss: PgBoss };

beforeAll(async () => {
  testDb = await startTestDb();
  deps = await createTestDeps(testDb.db, testDb.url);
});
afterAll(async () => {
  await deps.boss.stop();
  await testDb.stop();
});
beforeEach(async () => {
  await resetDb(testDb.db);
});

async function customerWith(overrides: Parameters<typeof createCustomer>[1] = {}): Promise<CustomerWithCoupons> {
  const row = await createCustomer(testDb.db, {
    coupons: [
      { code: 'WELCOME10', expired: false, discount_bp: 1000, category: null },
      { code: 'FURNITURE20', expired: false, discount_bp: 2000, category: 'furniture' },
      { code: 'OLD5', expired: true, discount_bp: 500, category: null },
    ],
    ...overrides,
  });
  const customer = await findCustomerById(testDb.db, row.id);
  if (!customer) throw new Error('customer fixture missing');
  return customer;
}

describe('quoteOrder', () => {
  it('prices lines in the customer currency with VAT and a coupon typed with spaces and lowercase', async () => {
    const customer = await customerWith();
    const chair = await createProduct(testDb.db, { name: 'Oak Dining Chair', category: 'furniture', price_gbp_minor: 12900 });
    const kb = await createProduct(testDb.db, { name: 'Mechanical Keyboard', category: 'electronics', price_gbp_minor: 8900 });
    const quote = await quoteOrder(deps, {
      customer,
      request: { lines: [{ productId: chair.id, quantity: 2 }, { productId: kb.id, quantity: 1 }], couponCode: ' welcome10 ' },
    });
    const expected = priceOrder([
      { productId: chair.id, productName: 'Oak Dining Chair', category: 'furniture', unitPriceMinor: 12900, quantity: 2 },
      { productId: kb.id, productName: 'Mechanical Keyboard', category: 'electronics', unitPriceMinor: 8900, quantity: 1 },
    ], 2000, { code: 'WELCOME10', discountBp: 1000, category: null });
    expect(quote).toEqual({
      currency: 'GBP', vatRateBp: 2000, couponCode: 'WELCOME10', couponBp: 1000,
      lines: expected.lines,
      subtotalMinor: expected.subtotalMinor, discountMinor: expected.discountMinor, netMinor: expected.netMinor,
      vatMinor: expected.vatMinor, totalMinor: expected.totalMinor,
    });
  });

  it('merges duplicate product lines and re-validates the merged quantity', async () => {
    const customer = await customerWith();
    const p = await createProduct(testDb.db, { price_gbp_minor: 1000 });
    const quote = await quoteOrder(deps, {
      customer, request: { lines: [{ productId: p.id, quantity: 2 }, { productId: p.id, quantity: 3 }] },
    });
    expect(quote.lines).toHaveLength(1);
    expect(quote.lines[0]).toMatchObject({ productId: p.id, quantity: 5, subtotalMinor: 5000 });
    await expect(quoteOrder(deps, {
      customer, request: { lines: [{ productId: p.id, quantity: 60 }, { productId: p.id, quantity: 41 }] },
    })).rejects.toMatchObject({ code: 'VALIDATION_FAILED', details: { productId: p.id, quantity: 101 } });
  });

  it('uses the EUR price and IE VAT for an IE/EUR customer', async () => {
    const customer = await customerWith({ delivery_country: 'IE', order_currency: 'EUR' });
    const p = await createProduct(testDb.db, { price_gbp_minor: 1000, price_eur_minor: 1200 });
    const quote = await quoteOrder(deps, { customer, request: { lines: [{ productId: p.id, quantity: 1 }] } });
    expect(quote).toMatchObject({ currency: 'EUR', vatRateBp: 2300, couponCode: null, couponBp: null, totalMinor: 1476 });
  });

  it('rejects an unknown product and a product without a price in the order currency (naming it)', async () => {
    const customer = await customerWith({ order_currency: 'EUR' });
    const desk = await createProduct(testDb.db, { name: 'Walnut Standing Desk', price_gbp_minor: 54900, price_eur_minor: null });
    await expect(quoteOrder(deps, { customer, request: { lines: [{ productId: 'prod_nope', quantity: 1 }] } }))
      .rejects.toMatchObject({ code: 'PRODUCT_NOT_FOUND', details: { productId: 'prod_nope' } });
    await expect(quoteOrder(deps, { customer, request: { lines: [{ productId: desk.id, quantity: 1 }] } }))
      .rejects.toMatchObject({
        code: 'PRODUCT_NOT_PRICED_IN_CURRENCY',
        details: { productId: desk.id, productName: 'Walnut Standing Desk' },
      });
  });

  it('rejects ineligible coupons with the checkCoupon code', async () => {
    const customer = await customerWith();
    const kb = await createProduct(testDb.db, { category: 'electronics' });
    const lines = [{ productId: kb.id, quantity: 1 }];
    await expect(quoteOrder(deps, { customer, request: { lines, couponCode: 'NOPE' } }))
      .rejects.toMatchObject({ code: 'COUPON_NOT_FOUND' });
    await expect(quoteOrder(deps, { customer, request: { lines, couponCode: 'old5' } }))
      .rejects.toMatchObject({ code: 'COUPON_EXPIRED' });
    await expect(quoteOrder(deps, { customer, request: { lines, couponCode: 'FURNITURE20' } }))
      .rejects.toMatchObject({ code: 'COUPON_NOT_APPLICABLE' });
  });

  it('rejects a coupon with an active redemption as COUPON_ALREADY_USED', async () => {
    const customer = await customerWith();
    const p = await createProduct(testDb.db);
    await testDb.db.insertInto('coupon_redemptions')
      .values({ customer_id: customer.id, code: 'WELCOME10', status: 'redeemed' }).execute();
    await expect(quoteOrder(deps, {
      customer, request: { lines: [{ productId: p.id, quantity: 1 }], couponCode: 'welcome10' },
    })).rejects.toMatchObject({ code: 'COUPON_ALREADY_USED' });
  });
});
