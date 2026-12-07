import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { OrderStatus, PaymentStatus } from '@fena/contracts';
import { startTestDb, resetDb } from '../../test/db.js';
import { createCustomer, createOrderFixture, createProduct } from '../../test/factories.js';
import { seed } from './seed/seed.js';
import type { Db } from './database.js';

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

describe('schema', () => {
  const ALLOWED = new Set([
    'pending/awaiting', 'confirmed/paid', 'confirmed/refund_pending', 'confirmed/refund_failed',
    'cancelled/expired', 'cancelled/cancelled', 'cancelled/refund_pending', 'cancelled/refund_failed',
    'cancelled/refunded',
  ]);
  const combos = OrderStatus.options.flatMap((o) => PaymentStatus.options.map((p) => [o, p] as const));

  it.each(combos)('order_payment_status_pair for (%s, %s)', async (orderStatus, paymentStatus) => {
    const c = await createCustomer(db);
    const p = await createProduct(db);
    const attempt = createOrderFixture(db, {
      customerId: c.id,
      lines: [{ productId: p.id, quantity: 1, unitPriceMinor: 1000 }],
      orderStatus,
      paymentStatus,
    });
    if (ALLOWED.has(`${orderStatus}/${paymentStatus}`)) await expect(attempt).resolves.toBeDefined();
    else await expect(attempt).rejects.toMatchObject({ code: '23514' });
  });

  it('rejects inconsistent totals', async () => {
    const c = await createCustomer(db);
    await expect(
      sql`INSERT INTO orders (customer_id, customer_email, delivery_country, currency, vat_rate_bp,
        subtotal_minor, discount_minor, net_minor, vat_minor, total_minor, order_status, payment_status, expires_at)
        VALUES (${c.id}, 'x@example.com', 'GB', 'GBP', 2000, 100, 0, 100, 20, 999,
        'pending', 'awaiting', now())`.execute(db),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('makes order_events append-only', async () => {
    const c = await createCustomer(db);
    const p = await createProduct(db);
    const order = await createOrderFixture(db, {
      customerId: c.id,
      lines: [{ productId: p.id, quantity: 1, unitPriceMinor: 1000 }],
    });
    await sql`INSERT INTO order_events (order_id, type) VALUES (${order.id}, 'order_created')`.execute(db);
    await expect(sql`UPDATE order_events SET type = 'x'`.execute(db)).rejects.toThrow(/append-only/);
    await expect(sql`DELETE FROM order_events`.execute(db)).rejects.toThrow(/append-only/);
  });

  it('allows one active coupon redemption per customer and code', async () => {
    const c = await createCustomer(db, {
      coupons: [{ code: 'WELCOME10', discount_bp: 1000 }],
    });
    const insert = (status: string) =>
      sql`INSERT INTO coupon_redemptions (customer_id, code, status) VALUES (${c.id}, 'WELCOME10', ${status})`.execute(db);
    await insert('reserved');
    await expect(insert('reserved')).rejects.toMatchObject({ code: '23505' });
    await expect(insert('redeemed')).rejects.toMatchObject({ code: '23505' });
    await expect(insert('released')).resolves.toBeDefined();
  });

  it('generates sequential order references', async () => {
    const c = await createCustomer(db);
    const p = await createProduct(db);
    const line = { productId: p.id, quantity: 1, unitPriceMinor: 1000 };
    const first = await createOrderFixture(db, { customerId: c.id, lines: [line] });
    const second = await createOrderFixture(db, { customerId: c.id, lines: [line] });
    expect(first.reference).toBe('FN-000001');
    expect(second.reference).toBe('FN-000002');
  });

  it('seeds idempotently and converts percentages to basis points', async () => {
    await seed(db);
    await seed(db);
    const { count } = await db.selectFrom('customers').select(db.fn.countAll<string>().as('count')).executeTakeFirstOrThrow();
    expect(Number(count)).toBe(3);
    const coupon = (customerId: string, code: string) =>
      db.selectFrom('customer_coupons').select('discount_bp').where('customer_id', '=', customerId).where('code', '=', code).executeTakeFirstOrThrow();
    expect((await coupon('cust_alice', 'FURNITURE20')).discount_bp).toBe(2000);
    expect((await coupon('cust_bram', 'SAVE12_5')).discount_bp).toBe(1250);
    expect((await coupon('cust_alice', 'FREEBIE')).discount_bp).toBe(10000);
  });

  it('re-seeding keeps live stock and customer counters (runs on every compose up)', async () => {
    await seed(db);
    await db.updateTable('products').set({ in_stock: 3 }).where('id', '=', 'prod_keyboard').execute();
    await db.updateTable('customers').set({ completed_orders_count: 7 }).where('id', '=', 'cust_alice').execute();
    await seed(db);
    const product = await db.selectFrom('products').select('in_stock').where('id', '=', 'prod_keyboard').executeTakeFirstOrThrow();
    const customer = await db.selectFrom('customers').select('completed_orders_count')
      .where('id', '=', 'cust_alice').executeTakeFirstOrThrow();
    expect([product.in_stock, customer.completed_orders_count]).toEqual([3, 7]);
  });
});
