import type { PgBoss } from 'pg-boss';
import { sql } from 'kysely';
import type { CreateOrderRequest } from '@fena/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, startTestDb, type TestDb } from '../../../../test/db.js';
import { createTestDeps } from '../../../../test/deps.js';
import { createCustomer, createProduct } from '../../../../test/factories.js';
import type { Deps } from '../../../shared/deps.js';
import { findCustomerById, type CustomerWithCoupons } from '../../customers/customers.repository.js';
import { priceOrder } from '../domain/pricing.js';
import { createOrder } from './create-order.js';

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

interface JobRow { name: string; data: Record<string, unknown>; start_after: Date; singleton_key: string | null }
const jobs = async (name: string) =>
  (await sql<JobRow>`SELECT name, data, start_after, singleton_key FROM pgboss.job WHERE name = ${name}`
    .execute(testDb.db)).rows;
const orderCount = async () =>
  Number((await sql<{ n: string }>`SELECT count(*) AS n FROM orders`.execute(testDb.db)).rows[0]?.n);
const stockOf = async (id: string) =>
  (await testDb.db.selectFrom('products').select('in_stock').where('id', '=', id).executeTakeFirstOrThrow()).in_stock;

/** Seed-like fixtures: Alice (GB/GBP) with her coupons, plus chair, keyboard, desk (GBP only), monitor (1 left). */
async function seedLike() {
  const row = await createCustomer(testDb.db, {
    id: 'cust_alice', email: 'alice@example.com',
    coupons: [
      { code: 'WELCOME10', expired: false, discount_bp: 1000, category: null },
      { code: 'FREEBIE', expired: false, discount_bp: 10000, category: null },
    ],
  });
  const eurRow = await createCustomer(testDb.db, { id: 'cust_chloe', email: 'chloe@example.com', order_currency: 'EUR' });
  const chair = await createProduct(testDb.db, {
    id: 'prod_oak_chair', name: 'Oak Dining Chair', category: 'furniture', in_stock: 25,
    price_gbp_minor: 12900, price_eur_minor: 14900,
  });
  const keyboard = await createProduct(testDb.db, {
    id: 'prod_keyboard', name: 'Mechanical Keyboard', category: 'electronics', in_stock: 40,
    price_gbp_minor: 8900, price_eur_minor: 9900,
  });
  const desk = await createProduct(testDb.db, {
    id: 'prod_walnut_desk', name: 'Walnut Standing Desk', category: 'furniture', in_stock: 8,
    price_gbp_minor: 54900, price_eur_minor: null,
  });
  const monitor = await createProduct(testDb.db, {
    id: 'prod_monitor', name: '27-inch 4K Monitor', category: 'electronics', in_stock: 1,
    price_gbp_minor: 34900, price_eur_minor: 39900,
  });
  const alice = (await findCustomerById(testDb.db, row.id)) as CustomerWithCoupons;
  const chloe = (await findCustomerById(testDb.db, eurRow.id)) as CustomerWithCoupons;
  return { alice, chloe, chair, keyboard, desk, monitor };
}

const twoLines = (chairId: string, kbId: string) => [{ productId: chairId, quantity: 2 }, { productId: kbId, quantity: 1 }];
const expectedTwoLinesTotal = (chairId: string, kbId: string, discountBp: number | null) => priceOrder([
  { productId: chairId, productName: 'Oak Dining Chair', category: 'furniture', unitPriceMinor: 12900, quantity: 2 },
  { productId: kbId, productName: 'Mechanical Keyboard', category: 'electronics', unitPriceMinor: 8900, quantity: 1 },
], 2000, discountBp === null ? null : { code: 'X', discountBp, category: null });

describe('createOrder', () => {
  it('creates a pending/awaiting order with reservations and an order.expire job at expires_at', async () => {
    const { alice, chair, keyboard } = await seedLike();
    const priced = expectedTwoLinesTotal(chair.id, keyboard.id, 1000);
    const request: CreateOrderRequest = {
      email: ' Alice@Example.com ', lines: twoLines(chair.id, keyboard.id), couponCode: 'welcome10',
      expectedTotalMinor: priced.totalMinor,
    };
    const order = await createOrder(deps, { customer: alice, request, idempotencyKey: 'k1', requestId: 'req-1' });

    expect(order).toMatchObject({
      orderStatus: 'pending', paymentStatus: 'awaiting', currency: 'GBP', couponCode: 'WELCOME10', couponBp: 1000,
      subtotalMinor: priced.subtotalMinor, discountMinor: priced.discountMinor, vatMinor: priced.vatMinor,
      totalMinor: priced.totalMinor,
    });
    expect(order.lines).toHaveLength(2);
    expect(order.events.map((e) => e.type)).toEqual(['order_created']);
    expect(await stockOf(chair.id)).toBe(23);
    expect(await stockOf(keyboard.id)).toBe(39);
    const redemption = await testDb.db.selectFrom('coupon_redemptions').selectAll().executeTakeFirstOrThrow();
    expect(redemption).toMatchObject({ code: 'WELCOME10', status: 'reserved', order_id: order.id });

    const row = await testDb.db.selectFrom('orders').selectAll().where('id', '=', order.id).executeTakeFirstOrThrow();
    expect(row.expires_at.getTime() - row.created_at.getTime()).toBe(10 * 60_000);
    expect(row.idempotency_key).toBe('k1');
    const [job] = await jobs('order.expire');
    expect(job?.data).toEqual({ orderId: order.id, requestId: 'req-1' });
    expect(job?.singleton_key).toBe(order.id);
    expect(Math.abs((job?.start_after.getTime() ?? 0) - row.expires_at.getTime())).toBeLessThan(1000);
  });

  it('rejects an email that is not the session customer', async () => {
    const { alice, chair } = await seedLike();
    await expect(createOrder(deps, {
      customer: alice, idempotencyKey: 'k',
      request: { email: 'bob@example.com', lines: [{ productId: chair.id, quantity: 1 }], expectedTotalMinor: 15480 },
    })).rejects.toMatchObject({ code: 'EMAIL_MISMATCH' });
    expect(await orderCount()).toBe(0);
  });

  it('rejects a product not priced in the customer currency, naming it', async () => {
    const { chloe, desk } = await seedLike();
    await expect(createOrder(deps, {
      customer: chloe, idempotencyKey: 'k',
      request: { email: 'chloe@example.com', lines: [{ productId: desk.id, quantity: 1 }], expectedTotalMinor: 1 },
    })).rejects.toMatchObject({
      code: 'PRODUCT_NOT_PRICED_IN_CURRENCY', details: { productId: desk.id, productName: 'Walnut Standing Desk' },
    });
  });

  it('QUOTE_CHANGED when expectedTotalMinor is off by one; nothing persisted', async () => {
    const { alice, chair, keyboard } = await seedLike();
    const { totalMinor } = expectedTwoLinesTotal(chair.id, keyboard.id, null);
    await expect(createOrder(deps, {
      customer: alice, idempotencyKey: 'k',
      request: { email: 'alice@example.com', lines: twoLines(chair.id, keyboard.id), expectedTotalMinor: totalMinor + 1 },
    })).rejects.toMatchObject({ code: 'QUOTE_CHANGED', details: { expectedTotalMinor: totalMinor + 1, totalMinor } });
    expect(await orderCount()).toBe(0);
    expect(await stockOf(chair.id)).toBe(25);
    expect(await stockOf(keyboard.id)).toBe(40);
    expect(await jobs('order.expire')).toHaveLength(0);
  });

  it('OUT_OF_STOCK names the product and rolls back other reservations', async () => {
    const { alice, chair, monitor } = await seedLike();
    const lines = [{ productId: chair.id, quantity: 1 }, { productId: monitor.id, quantity: 2 }];
    const { totalMinor } = priceOrder([
      { productId: chair.id, productName: 'c', category: null, unitPriceMinor: 12900, quantity: 1 },
      { productId: monitor.id, productName: 'm', category: null, unitPriceMinor: 34900, quantity: 2 },
    ], 2000, null);
    await expect(createOrder(deps, {
      customer: alice, idempotencyKey: 'k', request: { email: 'alice@example.com', lines, expectedTotalMinor: totalMinor },
    })).rejects.toMatchObject({ code: 'OUT_OF_STOCK', details: { productId: monitor.id, productName: '27-inch 4K Monitor' } });
    expect(await orderCount()).toBe(0);
    expect(await stockOf(chair.id)).toBe(25);
  });

  it('merges duplicate product lines into one order line', async () => {
    const { alice, chair } = await seedLike();
    const order = await createOrder(deps, {
      customer: alice, idempotencyKey: 'k',
      request: {
        email: 'alice@example.com', expectedTotalMinor: 3 * 15480,
        lines: [{ productId: chair.id, quantity: 1 }, { productId: chair.id, quantity: 2 }],
      },
    });
    expect(order.lines).toHaveLength(1);
    expect(order.lines[0]).toMatchObject({ productId: chair.id, quantity: 3 });
    expect(await stockOf(chair.id)).toBe(22);
  });

  it('same idempotency key sequentially returns the same order once (Review Focus 1)', async () => {
    const { alice, chair, keyboard } = await seedLike();
    const priced = expectedTwoLinesTotal(chair.id, keyboard.id, 1000);
    const input = {
      customer: alice, idempotencyKey: 'same-key',
      request: { email: 'alice@example.com', lines: twoLines(chair.id, keyboard.id), couponCode: 'WELCOME10', expectedTotalMinor: priced.totalMinor },
    };
    const first = await createOrder(deps, input);
    const second = await createOrder(deps, input);
    expect(second.id).toBe(first.id);
    expect(await orderCount()).toBe(1);
    expect(await stockOf(chair.id)).toBe(23);
    expect(await jobs('order.expire')).toHaveLength(1);
  });

  it('same idempotency key in parallel creates exactly one order (Review Focus 1)', async () => {
    const { alice, chair, keyboard } = await seedLike();
    const priced = expectedTwoLinesTotal(chair.id, keyboard.id, 1000);
    const input = {
      customer: alice, idempotencyKey: 'parallel-key',
      request: { email: 'alice@example.com', lines: twoLines(chair.id, keyboard.id), couponCode: 'welcome10', expectedTotalMinor: priced.totalMinor },
    };
    const [a, b] = await Promise.all([createOrder(deps, input), createOrder(deps, input)]);
    expect(a.id).toBe(b.id);
    expect(await orderCount()).toBe(1);
    expect(await stockOf(chair.id)).toBe(23);
    expect(await stockOf(keyboard.id)).toBe(39);
    expect(await jobs('order.expire')).toHaveLength(1);
  });

  it('same key with a different request body (M7): IDEMPOTENCY_KEY_REUSED, in parallel and sequentially', async () => {
    const { alice, chair, keyboard } = await seedLike();
    const priced = expectedTwoLinesTotal(chair.id, keyboard.id, 1000);
    const request = { email: 'alice@example.com', lines: twoLines(chair.id, keyboard.id), couponCode: 'WELCOME10', expectedTotalMinor: priced.totalMinor };
    // The body only matters through its hash (computed by the HTTP idempotency plugin), so both bodies may be valid.
    const send = (requestHash: string) => createOrder(deps, { customer: alice, idempotencyKey: 'k-m7', requestHash, request });
    const results = await Promise.allSettled([send('hash-a'), send('hash-b')]);
    const won = results.findIndex((r) => r.status === 'fulfilled');
    const lost = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(won).toBeGreaterThanOrEqual(0);
    expect(lost?.reason).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
    const [winnerHash, loserHash] = won === 0 ? ['hash-a', 'hash-b'] : ['hash-b', 'hash-a'];
    await expect(send(loserHash)).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
    expect((await send(winnerHash)).id).toBe((results[won] as PromiseFulfilledResult<{ id: string }>).value.id);
    expect(await orderCount()).toBe(1);
  });

  it('100% coupon confirms and pays immediately: no expiry job, confirmation queued', async () => {
    const { alice, chair } = await seedLike();
    const order = await createOrder(deps, {
      customer: alice, idempotencyKey: 'k', requestId: 'req-free',
      request: { email: 'alice@example.com', lines: [{ productId: chair.id, quantity: 1 }], couponCode: 'freebie', expectedTotalMinor: 0 },
    });
    expect(order).toMatchObject({ orderStatus: 'confirmed', paymentStatus: 'paid', totalMinor: 0, allowedActions: [] });
    expect(order.paidAt).not.toBeNull();
    expect(order.events.map((e) => e.type)).toEqual(['order_created', 'payment_approved', 'notification_queued']);
    expect(order.notifications).toMatchObject([{ type: 'order_confirmation', status: 'queued' }]);
    const redemption = await testDb.db.selectFrom('coupon_redemptions').selectAll().executeTakeFirstOrThrow();
    expect(redemption.status).toBe('redeemed');
    expect(await jobs('order.expire')).toHaveLength(0);
    const [notify] = await jobs('notification.send');
    expect(notify?.data).toMatchObject({ requestId: 'req-free' });
    const customer = await testDb.db.selectFrom('customers').select('completed_orders_count')
      .where('id', '=', alice.id).executeTakeFirstOrThrow();
    expect(customer.completed_orders_count).toBe(1);
  });

  it('5 parallel orders for the last unit: exactly one succeeds', async () => {
    const { alice, monitor } = await seedLike();
    const results = await Promise.allSettled(Array.from({ length: 5 }, (_, i) => createOrder(deps, {
      customer: alice, idempotencyKey: `race-${i}`,
      request: { email: 'alice@example.com', lines: [{ productId: monitor.id, quantity: 1 }], expectedTotalMinor: 41880 },
    })));
    const ok = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(ok).toHaveLength(1);
    expect(failed.map((r) => (r.reason as { code: string }).code)).toEqual(Array(4).fill('OUT_OF_STOCK'));
    expect(await stockOf(monitor.id)).toBe(0);
    expect(await orderCount()).toBe(1);
  });
});
