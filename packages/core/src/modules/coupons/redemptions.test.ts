import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, startTestDb } from '../../../test/db.js';
import { createCustomer, createOrderFixture, createProduct } from '../../../test/factories.js';
import type { Db } from '../../db/database.js';
import type { CustomerRow } from '../../db/types.js';
import { withTransaction } from '../../shared/transaction.js';
import { activeRedemptionCodes, redeemCoupon, releaseCoupon, reserveCoupon } from './redemptions.js';

let db: Db;
let stop: () => Promise<void>;

beforeAll(async () => {
  ({ db, stop } = await startTestDb());
});
afterAll(async () => {
  await stop();
});
beforeEach(async () => {
  await resetDb(db);
});

async function customerWithCoupon(): Promise<CustomerRow> {
  return createCustomer(db, { coupons: [{ code: 'WELCOME10', discount_bp: 1000, category: null }] });
}

async function orderFor(customer: CustomerRow) {
  const p = await createProduct(db);
  return createOrderFixture(db, { customerId: customer.id, lines: [{ productId: p.id, quantity: 1, unitPriceMinor: 1000 }] });
}

const statusOf = async (orderId: string) =>
  (await db.selectFrom('coupon_redemptions').select('status').where('order_id', '=', orderId).executeTakeFirst())?.status;

describe('coupon redemptions', () => {
  it('reserve → redeem keeps the code active; release frees it', async () => {
    const c = await customerWithCoupon();
    const o1 = await orderFor(c);
    await withTransaction(db, (trx) => reserveCoupon(trx, { customerId: c.id, code: 'WELCOME10', orderId: o1.id }));
    expect(await activeRedemptionCodes(db, c.id)).toEqual(['WELCOME10']);
    await withTransaction(db, (trx) => redeemCoupon(trx, o1.id));
    expect(await statusOf(o1.id)).toBe('redeemed');
    await withTransaction(db, (trx) => releaseCoupon(trx, o1.id));
    expect(await statusOf(o1.id)).toBe('redeemed');
    expect(await activeRedemptionCodes(db, c.id)).toEqual(['WELCOME10']);

    const c2 = await customerWithCoupon();
    const o2 = await orderFor(c2);
    await withTransaction(db, (trx) => reserveCoupon(trx, { customerId: c2.id, code: 'WELCOME10', orderId: o2.id }));
    await withTransaction(db, (trx) => releaseCoupon(trx, o2.id));
    expect(await statusOf(o2.id)).toBe('released');
    expect(await activeRedemptionCodes(db, c2.id)).toEqual([]);
  });

  it('redeem / release are no-ops for an order without a coupon', async () => {
    const c = await customerWithCoupon();
    const o = await orderFor(c);
    await withTransaction(db, async (trx) => {
      await redeemCoupon(trx, o.id);
      await releaseCoupon(trx, o.id);
    });
    expect(await statusOf(o.id)).toBeUndefined();
  });

  it('race: two parallel reservations of one code → one COUPON_ALREADY_USED', async () => {
    const c = await customerWithCoupon();
    const [o1, o2] = [await orderFor(c), await orderFor(c)];
    const results = await Promise.allSettled([o1, o2].map((o) =>
      withTransaction(db, (trx) => reserveCoupon(trx, { customerId: c.id, code: 'WELCOME10', orderId: o.id }))));
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toMatchObject({ code: 'COUPON_ALREADY_USED' });
    expect(await activeRedemptionCodes(db, c.id)).toEqual(['WELCOME10']);
  });
});
