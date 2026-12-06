import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, startTestDb } from '../../../test/db.js';
import { createCustomer, createOrderFixture, createProduct } from '../../../test/factories.js';
import type { Db } from '../../db/database.js';
import type { OrderRow } from '../../db/types.js';
import { withTransaction } from '../../shared/transaction.js';
import { applyTransition } from './order-transitions.js';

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

const minutesFromNow = (m: number) => new Date(Date.now() + m * 60_000);

async function pendingOrder(expiresAt: Date): Promise<OrderRow> {
  const customer = await createCustomer(db);
  const product = await createProduct(db);
  return createOrderFixture(db, {
    customerId: customer.id,
    lines: [{ productId: product.id, quantity: 1, unitPriceMinor: 1000 }],
    expiresAt,
  });
}

const customerOf = (order: OrderRow) =>
  db.selectFrom('customers').selectAll().where('id', '=', order.customer_id).executeTakeFirstOrThrow();
const eventsOf = (order: OrderRow) =>
  db.selectFrom('order_events').selectAll().where('order_id', '=', order.id).execute();

describe('applyTransition', () => {
  it('pays a pending order before expiry, once', async () => {
    const order = await pendingOrder(minutesFromNow(10));
    const pay = () => withTransaction(db, (trx) => applyTransition(trx, {
      orderId: order.id, transition: 'pay', timeGuard: 'before_expiry',
      event: { type: 'payment_approved', data: { amountMinor: order.total_minor } },
    }));

    const row = await pay();
    expect(row).toMatchObject({ order_status: 'confirmed', payment_status: 'paid' });
    expect(row?.paid_at).toBeInstanceOf(Date);
    expect(row?.cancelled_at).toBeNull();
    expect((await customerOf(order)).completed_orders_count).toBe(1);
    const events = await eventsOf(order);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'payment_approved', data: { amountMinor: order.total_minor } });

    await expect(pay()).resolves.toBeNull();
    expect((await customerOf(order)).completed_orders_count).toBe(1);
    expect(await eventsOf(order)).toHaveLength(1);
  });

  it('refuses to pay once expires_at has passed (DB now())', async () => {
    const order = await pendingOrder(minutesFromNow(-1));
    const row = await withTransaction(db, (trx) => applyTransition(trx, {
      orderId: order.id, transition: 'pay', timeGuard: 'before_expiry', event: { type: 'payment_approved' },
    }));
    expect(row).toBeNull();
    expect(await eventsOf(order)).toHaveLength(0);
  });

  it('expires at/after expiry: cancelled/expired, abandoned +1, cancelled_at set', async () => {
    const order = await pendingOrder(minutesFromNow(-1));
    const row = await withTransaction(db, (trx) => applyTransition(trx, {
      orderId: order.id, transition: 'expire', timeGuard: 'at_or_after_expiry', event: { type: 'order_expired' },
    }));
    expect(row).toMatchObject({ order_status: 'cancelled', payment_status: 'expired', paid_at: null });
    expect(row?.cancelled_at).toBeInstanceOf(Date);
    const customer = await customerOf(order);
    expect(customer).toMatchObject({ abandoned_orders_count: 1, completed_orders_count: 0 });
  });

  it('does not expire before expires_at', async () => {
    const order = await pendingOrder(minutesFromNow(10));
    const row = await withTransaction(db, (trx) => applyTransition(trx, {
      orderId: order.id, transition: 'expire', timeGuard: 'at_or_after_expiry', event: { type: 'order_expired' },
    }));
    expect(row).toBeNull();
    expect((await customerOf(order)).abandoned_orders_count).toBe(0);
  });

  it('keeps order status for request_refund and changes no counters', async () => {
    const customer = await createCustomer(db);
    const product = await createProduct(db);
    const order = await createOrderFixture(db, {
      customerId: customer.id, lines: [{ productId: product.id, quantity: 1, unitPriceMinor: 500 }],
      orderStatus: 'confirmed', paymentStatus: 'paid',
    });
    const row = await withTransaction(db, (trx) => applyTransition(trx, {
      orderId: order.id, transition: 'request_refund', event: { type: 'refund_requested' },
    }));
    expect(row).toMatchObject({ order_status: 'confirmed', payment_status: 'refund_pending' });
    expect(row?.paid_at).toEqual(order.paid_at);
    expect(row?.cancelled_at).toBeNull();
    expect(await customerOf(order)).toMatchObject({ completed_orders_count: 0, abandoned_orders_count: 0 });
  });

  it('keeps the original cancelled_at when an already-cancelled order is refunded', async () => {
    const customer = await createCustomer(db);
    const product = await createProduct(db);
    const order = await createOrderFixture(db, {
      customerId: customer.id, lines: [{ productId: product.id, quantity: 1, unitPriceMinor: 500 }],
      orderStatus: 'cancelled', paymentStatus: 'refund_pending',
    });
    const row = await withTransaction(db, (trx) => applyTransition(trx, {
      orderId: order.id, transition: 'refund_succeeded', event: { type: 'refund_succeeded' },
    }));
    expect(row).toMatchObject({ order_status: 'cancelled', payment_status: 'refunded' });
    expect(row?.cancelled_at).toEqual(order.cancelled_at);
  });

  it('late_payment_refund records paid_at (the money did arrive) and keeps cancelled_at', async () => {
    const customer = await createCustomer(db);
    const product = await createProduct(db);
    const order = await createOrderFixture(db, {
      customerId: customer.id, lines: [{ productId: product.id, quantity: 1, unitPriceMinor: 500 }],
      orderStatus: 'cancelled', paymentStatus: 'expired',
    });
    expect(order.paid_at).toBeNull();
    const row = await withTransaction(db, (trx) => applyTransition(trx, {
      orderId: order.id, transition: 'late_payment_refund', event: { type: 'refund_requested' },
    }));
    expect(row).toMatchObject({ order_status: 'cancelled', payment_status: 'refund_pending' });
    expect(row?.paid_at).toBeInstanceOf(Date);
    expect(row?.cancelled_at).toEqual(order.cancelled_at);
    expect(await customerOf(order)).toMatchObject({ completed_orders_count: 0, abandoned_orders_count: 0 });
  });

  it('pay racing expire after expires_at: expire wins, pay sees null', async () => {
    const order = await pendingOrder(minutesFromNow(-1));
    const results = await Promise.all([
      withTransaction(db, (trx) => applyTransition(trx, {
        orderId: order.id, transition: 'pay', timeGuard: 'before_expiry', event: { type: 'payment_approved' },
      })),
      withTransaction(db, (trx) => applyTransition(trx, {
        orderId: order.id, transition: 'expire', timeGuard: 'at_or_after_expiry', event: { type: 'order_expired' },
      })),
    ]);
    expect(results[0]).toBeNull();
    expect(results[1]).toMatchObject({ payment_status: 'expired' });
    expect(await eventsOf(order)).toHaveLength(1);
  });
});
