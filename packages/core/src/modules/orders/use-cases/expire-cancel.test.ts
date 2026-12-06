import type { PgBoss } from 'pg-boss';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDb, startTestDb, type TestDb } from '../../../../test/db.js';
import { createTestDeps } from '../../../../test/deps.js';
import {
  couponStatus, customerRow, eventTypes, orderRow, placeOrder, setExpiresIn, stockOf,
} from '../../../../test/place-order.js';
import type { Deps } from '../../../shared/deps.js';
import { cancelOrder } from './cancel-order.js';
import { expireOrder } from './expire-order.js';
import { sweepExpiredOrders } from './sweep-expired-orders.js';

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
  await sql`DELETE FROM pgboss.job`.execute(testDb.db);
});

describe('expireOrder', () => {
  it('expires an overdue order once: stock + coupon released, abandoned +1', async () => {
    const { customer, product, order } = await placeOrder(deps, { coupon: true });
    await setExpiresIn(testDb.db, order.id, -1000);

    expect(await expireOrder(deps, { orderId: order.id })).toBe('expired');
    expect(await expireOrder(deps, { orderId: order.id })).toBe('skipped');

    const row = await orderRow(testDb.db, order.id);
    expect(row).toMatchObject({ order_status: 'cancelled', payment_status: 'expired', paid_at: null });
    expect(await stockOf(testDb.db, product.id)).toBe(10);
    expect(await couponStatus(testDb.db, order.id)).toBe('released');
    expect((await customerRow(testDb.db, customer.id)).abandoned_orders_count).toBe(1);
    expect(await eventTypes(testDb.db, order.id)).toEqual(['order_created', 'order_expired']);
  });

  it('skips an order that is not yet due', async () => {
    const { product, order } = await placeOrder(deps);
    expect(await expireOrder(deps, { orderId: order.id })).toBe('skipped');
    expect((await orderRow(testDb.db, order.id)).payment_status).toBe('awaiting');
    expect(await stockOf(testDb.db, product.id)).toBe(8);
  });
});

describe('sweepExpiredOrders', () => {
  it('expires only overdue awaiting orders', async () => {
    const overdue = await Promise.all([1, 2, 3].map(() => placeOrder(deps)));
    const future = await placeOrder(deps);
    for (const { order } of overdue) await setExpiresIn(testDb.db, order.id, -1000);

    expect(await sweepExpiredOrders(deps)).toBe(3);
    for (const { order, product } of overdue) {
      expect((await orderRow(testDb.db, order.id)).payment_status).toBe('expired');
      expect(await stockOf(testDb.db, product.id)).toBe(10);
    }
    expect((await orderRow(testDb.db, future.order.id)).payment_status).toBe('awaiting');
    expect(await sweepExpiredOrders(deps)).toBe(0);
  });

  it('logs and skips an order whose expiry fails; the others still expire', async () => {
    const broken = await placeOrder(deps);
    const healthy = await Promise.all([1, 2].map(() => placeOrder(deps)));
    await setExpiresIn(testDb.db, broken.order.id, -5000); // first in expires_at order
    for (const { order } of healthy) await setExpiresIn(testDb.db, order.id, -1000);
    // releasing 2 units onto INT_MAX overflows the integer column → a non-retryable DB error for this order only
    await testDb.db.updateTable('products').set({ in_stock: 2147483647 }).where('id', '=', broken.product.id).execute();
    const logError = vi.spyOn(deps.logger, 'error');

    expect(await sweepExpiredOrders(deps)).toBe(2);
    for (const { order } of healthy) expect((await orderRow(testDb.db, order.id)).payment_status).toBe('expired');
    expect((await orderRow(testDb.db, broken.order.id)).payment_status).toBe('awaiting');
    expect(logError).toHaveBeenCalledTimes(1);
    expect(logError.mock.calls[0]?.[0]).toMatchObject({ orderId: broken.order.id });
    logError.mockRestore();
  });
});

describe('cancelOrder', () => {
  it('cancels an awaiting order: stock + coupon released, abandoned +1, later expiry is a no-op', async () => {
    const { customer, product, order } = await placeOrder(deps, { coupon: true });
    const detail = await cancelOrder(deps, { customerId: customer.id, orderId: order.id });

    expect(detail).toMatchObject({ orderStatus: 'cancelled', paymentStatus: 'cancelled', allowedActions: ['reorder'] });
    expect(detail.cancelledAt).not.toBeNull();
    expect(await stockOf(testDb.db, product.id)).toBe(10);
    expect(await couponStatus(testDb.db, order.id)).toBe('released');
    expect((await customerRow(testDb.db, customer.id)).abandoned_orders_count).toBe(1);

    await setExpiresIn(testDb.db, order.id, -1000);
    expect(await expireOrder(deps, { orderId: order.id })).toBe('skipped');
    expect(await stockOf(testDb.db, product.id)).toBe(10);
    expect(await eventTypes(testDb.db, order.id)).toEqual(['order_created', 'order_cancelled']);
  });

  it('rejects a second cancel and a cancel after expires_at with INVALID_TRANSITION', async () => {
    const { customer, product, order } = await placeOrder(deps);
    await cancelOrder(deps, { customerId: customer.id, orderId: order.id });
    await expect(cancelOrder(deps, { customerId: customer.id, orderId: order.id }))
      .rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    expect(await stockOf(testDb.db, product.id)).toBe(10);

    const late = await placeOrder(deps, { customerId: customer.id });
    await setExpiresIn(testDb.db, late.order.id, -1000);
    await expect(cancelOrder(deps, { customerId: customer.id, orderId: late.order.id }))
      .rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
  });

  it("another customer's order → ORDER_NOT_FOUND", async () => {
    const { order } = await placeOrder(deps);
    const { customer: other } = await placeOrder(deps);
    await expect(cancelOrder(deps, { customerId: other.id, orderId: order.id }))
      .rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    expect((await orderRow(testDb.db, order.id)).payment_status).toBe('awaiting');
  });
});
