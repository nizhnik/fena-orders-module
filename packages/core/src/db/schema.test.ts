import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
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

async function insertRawOrder(customerId: string, orderStatus: string, paymentStatus: string) {
  return sql`INSERT INTO orders (customer_id, customer_email, delivery_country, currency, vat_rate_bp,
      subtotal_minor, discount_minor, net_minor, vat_minor, total_minor, order_status, payment_status, expires_at)
    VALUES (${customerId}, 'x@example.com', 'GB', 'GBP', 2000, 100, 0, 100, 20, 120,
      ${orderStatus}, ${paymentStatus}, now() + interval '10 minutes')`.execute(db);
}

describe('schema', () => {
  it('rejects an invalid (order_status, payment_status) pair', async () => {
    const c = await createCustomer(db);
    await expect(insertRawOrder(c.id, 'pending', 'paid')).rejects.toMatchObject({ code: '23514' });
    await expect(insertRawOrder(c.id, 'pending', 'awaiting')).resolves.toBeDefined();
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
});
