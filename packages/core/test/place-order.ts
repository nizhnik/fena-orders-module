import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import type { Db } from '../src/db/database.js';
import type { Deps } from '../src/shared/deps.js';
import { findCustomerById, type CustomerWithCoupons } from '../src/modules/customers/customers.repository.js';
import { createOrder } from '../src/modules/orders/use-cases/create-order.js';
import { quoteOrder } from '../src/modules/orders/use-cases/quote-order.js';
import { createCustomer, createProduct } from './factories.js';

export const COUPON_CODE = 'SAVE10';

/**
 * Places a real order through createOrder (stock reserved, optional coupon reserved, order.expire job):
 * a fresh customer holding coupon SAVE10 (10%) buys 2 × a 1000-minor product that has 10 in stock.
 */
export async function placeOrder(deps: Deps, opts: { coupon?: boolean; customerId?: string } = {}) {
  const customerId = opts.customerId ?? (await createCustomer(deps.db, {
    coupons: [{ code: COUPON_CODE, expired: false, discount_bp: 1000, category: null }],
  })).id;
  const customer = (await findCustomerById(deps.db, customerId)) as CustomerWithCoupons;
  const product = await createProduct(deps.db, { in_stock: 10, price_gbp_minor: 1000 });
  const request = { lines: [{ productId: product.id, quantity: 2 }], couponCode: opts.coupon ? COUPON_CODE : undefined };
  const quote = await quoteOrder(deps, { customer, request });
  const order = await createOrder(deps, {
    customer, idempotencyKey: randomUUID(),
    request: { ...request, email: customer.email, expectedTotalMinor: quote.totalMinor },
  });
  return { customer, product, order };
}

/** Moves an order's expiry relative to DB now() (negative = already overdue). */
export async function setExpiresIn(db: Db, orderId: string, milliseconds: number): Promise<void> {
  await sql`UPDATE orders SET expires_at = now() + make_interval(secs => ${milliseconds / 1000})
    WHERE id = ${orderId}`.execute(db);
}

export const stockOf = async (db: Db, productId: string): Promise<number> =>
  (await db.selectFrom('products').select('in_stock').where('id', '=', productId).executeTakeFirstOrThrow()).in_stock;

export const customerRow = (db: Db, id: string) =>
  db.selectFrom('customers').selectAll().where('id', '=', id).executeTakeFirstOrThrow();

export const orderRow = (db: Db, id: string) =>
  db.selectFrom('orders').selectAll().where('id', '=', id).executeTakeFirstOrThrow();

export const eventTypes = async (db: Db, orderId: string): Promise<string[]> =>
  (await db.selectFrom('order_events').select('type').where('order_id', '=', orderId).orderBy('id').execute())
    .map((e) => e.type);

export const couponStatus = async (db: Db, orderId: string): Promise<string | undefined> =>
  (await db.selectFrom('coupon_redemptions').select('status').where('order_id', '=', orderId).executeTakeFirst())?.status;

export const jobCount = async (db: Db, name: string): Promise<number> =>
  Number((await sql<{ n: string }>`SELECT count(*) AS n FROM pgboss.job WHERE name = ${name}`.execute(db)).rows[0]?.n);
