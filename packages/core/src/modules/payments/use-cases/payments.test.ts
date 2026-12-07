import type { PgBoss } from 'pg-boss';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, startTestDb, type TestDb } from '../../../../test/db.js';
import { createTestDeps } from '../../../../test/deps.js';
import { createCustomer, createOrderFixture, createProduct } from '../../../../test/factories.js';
import {
  couponStatus, customerRow, eventTypes, jobCount, orderRow, placeOrder, setExpiresIn, stockOf,
} from '../../../../test/place-order.js';
import type { Deps } from '../../../shared/deps.js';
import { cancelOrder } from '../../orders/use-cases/cancel-order.js';
import { expireOrder } from '../../orders/use-cases/expire-order.js';
import { attemptPayment } from './attempt-payment.js';
import { recordPaymentOutcome } from './record-payment-outcome.js';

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

const attemptsOf = (orderId: string) =>
  testDb.db.selectFrom('payment_attempts').selectAll().where('order_id', '=', orderId).orderBy('created_at').execute();
const refundsOf = (orderId: string) =>
  testDb.db.selectFrom('refunds').selectAll().where('order_id', '=', orderId).execute();
const notificationsOf = (orderId: string) =>
  testDb.db.selectFrom('notifications').selectAll().where('order_id', '=', orderId).execute();
const pay = (customerId: string, orderId: string, outcome: 'approved' | 'declined', key: string) =>
  attemptPayment(deps, { customerId, orderId, outcome, idempotencyKey: key });

describe('attemptPayment', () => {
  it('decline then approve → confirmed/paid, coupon redeemed, confirmation queued', async () => {
    const { customer, order } = await placeOrder(deps, { coupon: true });
    const declined = await pay(customer.id, order.id, 'declined', 'k1');
    expect(declined).toMatchObject({ orderStatus: 'pending', paymentStatus: 'awaiting' });
    expect(declined.paymentAttempts).toEqual([expect.objectContaining({ outcome: 'declined', late: false })]);

    const paid = await pay(customer.id, order.id, 'approved', 'k2');
    expect(paid).toMatchObject({ orderStatus: 'confirmed', paymentStatus: 'paid' });
    expect(paid.paidAt).not.toBeNull();
    const attempts = await attemptsOf(order.id);
    expect(attempts.map((a) => [a.outcome, a.late, a.amount_minor])).toEqual([
      ['declined', false, order.totalMinor], ['approved', false, order.totalMinor],
    ]);
    expect(attempts[1]).toMatchObject({ provider_reference: 'test-pay-ref', idempotency_key: 'k2' });
    expect((await customerRow(testDb.db, customer.id)).completed_orders_count).toBe(1);
    expect(await couponStatus(testDb.db, order.id)).toBe('redeemed');
    expect(await notificationsOf(order.id)).toEqual([
      expect.objectContaining({ type: 'order_confirmation', status: 'queued' }),
    ]);
    expect(await jobCount(testDb.db, 'notification.send')).toBe(1);
    expect(await eventTypes(testDb.db, order.id)).toEqual([
      'order_created', 'payment_declined', 'payment_approved', 'notification_queued',
    ]);
  });

  it("another customer's order → ORDER_NOT_FOUND, provider not called", async () => {
    const { order } = await placeOrder(deps);
    const { customer: other } = await placeOrder(deps);
    await expect(pay(other.id, order.id, 'approved', 'k')).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    expect(await attemptsOf(order.id)).toHaveLength(0);
  });

  it('stale tab: approve after expires_at while expiry has not run → expired, late approval, auto-refund', async () => {
    const { customer, product, order } = await placeOrder(deps, { coupon: true });
    expect(await stockOf(testDb.db, product.id)).toBe(8);
    await setExpiresIn(testDb.db, order.id, -1000);

    const detail = await pay(customer.id, order.id, 'approved', 'k1');
    expect(detail).toMatchObject({ orderStatus: 'cancelled', paymentStatus: 'refund_pending' });
    expect(detail.paidAt).not.toBeNull();
    expect(detail.paymentAttempts).toEqual([expect.objectContaining({ outcome: 'approved', late: true })]);
    expect(await refundsOf(order.id)).toEqual([
      expect.objectContaining({ status: 'pending', amount_minor: order.totalMinor }),
    ]);
    expect(await jobCount(testDb.db, 'refund.process')).toBe(1);
    expect(await stockOf(testDb.db, product.id)).toBe(10);
    expect(await couponStatus(testDb.db, order.id)).toBe('released');
    expect(await customerRow(testDb.db, customer.id))
      .toMatchObject({ abandoned_orders_count: 1, completed_orders_count: 0 });
    expect(await notificationsOf(order.id)).toHaveLength(0);
    expect(await eventTypes(testDb.db, order.id)).toEqual([
      'order_created', 'order_expired', 'payment_approved_late', 'refund_requested',
    ]);
    expect(await expireOrder(deps, { orderId: order.id })).toBe('skipped');
  });

  it('approve on an already expired order → late path, stock not released twice', async () => {
    const { customer, product, order } = await placeOrder(deps);
    await setExpiresIn(testDb.db, order.id, -1000);
    expect(await expireOrder(deps, { orderId: order.id })).toBe('expired');

    const detail = await pay(customer.id, order.id, 'approved', 'k1');
    expect(detail).toMatchObject({ orderStatus: 'cancelled', paymentStatus: 'refund_pending' });
    expect(await stockOf(testDb.db, product.id)).toBe(10);
    expect((await customerRow(testDb.db, customer.id)).abandoned_orders_count).toBe(1);
  });

  it('approve on a customer-cancelled order → late path as well', async () => {
    const { customer, order } = await placeOrder(deps);
    await cancelOrder(deps, { customerId: customer.id, orderId: order.id });

    const detail = await pay(customer.id, order.id, 'approved', 'k1');
    expect(detail).toMatchObject({ orderStatus: 'cancelled', paymentStatus: 'refund_pending' });
    expect(detail.paymentAttempts).toEqual([expect.objectContaining({ late: true })]);
    expect(await refundsOf(order.id)).toHaveLength(1);
    expect(await jobCount(testDb.db, 'refund.process')).toBe(1);
  });

  it('decline on a non-payable order → INVALID_TRANSITION, no attempt recorded', async () => {
    const { customer, order } = await placeOrder(deps);
    await setExpiresIn(testDb.db, order.id, -1000);
    await expect(pay(customer.id, order.id, 'declined', 'k1')).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    await expireOrder(deps, { orderId: order.id });
    await expect(pay(customer.id, order.id, 'declined', 'k2')).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    expect(await attemptsOf(order.id)).toHaveLength(0);
  });

  it('approve on a paid order with a new key → INVALID_TRANSITION', async () => {
    const { customer, order } = await placeOrder(deps);
    await pay(customer.id, order.id, 'approved', 'k1');
    await expect(pay(customer.id, order.id, 'approved', 'k2')).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    expect(await attemptsOf(order.id)).toHaveLength(1);
  });

  it('retrying a successful approve with the same key returns the order without calling the provider', async () => {
    const { customer, order } = await placeOrder(deps);
    let providerCalls = 0;
    const spied: Deps = { ...deps, paymentProvider: {
      authorise: async (input) => { providerCalls++; return deps.paymentProvider.authorise(input); },
    } };
    const input = { customerId: customer.id, orderId: order.id, outcome: 'approved' as const, idempotencyKey: 'K' };
    const first = await attemptPayment(spied, input);
    const retry = await attemptPayment(spied, input);
    expect(retry).toMatchObject({ orderStatus: 'confirmed', paymentStatus: 'paid' });
    expect(retry).toEqual(first);
    expect(providerCalls).toBe(1);
    expect(await attemptsOf(order.id)).toHaveLength(1);
  });

  it('passes the idempotency key to the provider and the request id into queued jobs', async () => {
    const { customer, order } = await placeOrder(deps);
    const late = await placeOrder(deps);
    await setExpiresIn(testDb.db, late.order.id, -1000);
    const keys: string[] = [];
    const spied: Deps = { ...deps, paymentProvider: {
      authorise: async (input) => { keys.push(input.idempotencyKey); return deps.paymentProvider.authorise(input); },
    } };
    await attemptPayment(spied, { customerId: customer.id, orderId: order.id, outcome: 'approved', idempotencyKey: 'K1', requestId: 'req-1' });
    await attemptPayment(spied, {
      customerId: late.customer.id, orderId: late.order.id, outcome: 'approved', idempotencyKey: 'K2', requestId: 'req-2',
    });
    expect(keys).toEqual(['K1', 'K2']);
    const { rows } = await sql<{ name: string; request_id: string | null }>`
      SELECT name, data->>'requestId' AS request_id FROM pgboss.job
      WHERE name IN ('notification.send', 'refund.process') ORDER BY name`.execute(testDb.db);
    expect(rows).toEqual([
      { name: 'notification.send', request_id: 'req-1' }, { name: 'refund.process', request_id: 'req-2' },
    ]);
  });

  it.each([
    ['confirmed', 'paid'], ['cancelled', 'refund_pending'],
  ] as const)('approve on %s/%s → INVALID_TRANSITION before the provider is called', async (orderStatus, paymentStatus) => {
    const customer = await createCustomer(testDb.db);
    const product = await createProduct(testDb.db);
    const order = await createOrderFixture(testDb.db, {
      customerId: customer.id, lines: [{ productId: product.id, quantity: 1, unitPriceMinor: 1000 }],
      orderStatus, paymentStatus,
    });
    let providerCalls = 0;
    const spied: Deps = { ...deps, paymentProvider: {
      authorise: async (input) => { providerCalls++; return deps.paymentProvider.authorise(input); },
    } };
    for (const outcome of ['approved', 'declined'] as const) {
      await expect(attemptPayment(spied, { customerId: customer.id, orderId: order.id, outcome, idempotencyKey: outcome }))
        .rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    }
    expect(providerCalls).toBe(0);
    expect(await attemptsOf(order.id)).toHaveLength(0);
  });
});

describe('payment provider timeout', () => {
  it('a hung provider call is rejected after providerTimeoutMs and records nothing', async () => {
    const { customer, order } = await placeOrder(deps);
    const hung: Deps = {
      ...deps, config: { ...deps.config, providerTimeoutMs: 50 },
      paymentProvider: { authorise: () => new Promise(() => undefined) },
    };
    await expect(attemptPayment(hung, { customerId: customer.id, orderId: order.id, outcome: 'approved', idempotencyKey: 'k' }))
      .rejects.toThrow('Payment provider timed out after 50ms');
    expect(await attemptsOf(order.id)).toHaveLength(0);
    expect((await orderRow(testDb.db, order.id)).payment_status).toBe('awaiting');
  });
});

describe('recordPaymentOutcome idempotency', () => {
  const outcome = (orderId: string, key: string) => ({
    orderId, outcome: 'approved' as const, providerReference: 'p1', declineReason: null, idempotencyKey: key,
  });

  it('a replayed key is a no-op, also after the order moved on', async () => {
    const { customer, order } = await placeOrder(deps);
    await recordPaymentOutcome(deps, { ...outcome(order.id, 'k1'), outcome: 'declined', declineReason: 'x' });
    await recordPaymentOutcome(deps, outcome(order.id, 'k2'));
    await recordPaymentOutcome(deps, { ...outcome(order.id, 'k1'), outcome: 'declined', declineReason: 'x' });
    await recordPaymentOutcome(deps, outcome(order.id, 'k2'));
    expect(await attemptsOf(order.id)).toHaveLength(2);
    expect((await customerRow(testDb.db, customer.id)).completed_orders_count).toBe(1);
  });

  it('concurrent deliveries of the same approval record one attempt', async () => {
    const { order } = await placeOrder(deps);
    const results = await Promise.allSettled([1, 2, 3].map(() => recordPaymentOutcome(deps, outcome(order.id, 'k1'))));
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled']);
    expect(await attemptsOf(order.id)).toHaveLength(1);
    expect((await orderRow(testDb.db, order.id)).payment_status).toBe('paid');
  });

  it('the unique (order_id, idempotency_key) the replay guard relies on is the named constraint', async () => {
    const { order } = await placeOrder(deps);
    const row = { order_id: order.id, outcome: 'approved' as const, amount_minor: 1, idempotency_key: 'dup' };
    await testDb.db.insertInto('payment_attempts').values(row).execute();
    await expect(testDb.db.insertInto('payment_attempts').values(row).execute())
      .rejects.toMatchObject({ code: '23505', constraint: 'payment_attempts_order_id_idempotency_key_key' });
  });

  it('unknown order → ORDER_NOT_FOUND', async () => {
    await expect(recordPaymentOutcome(deps, outcome('00000000-0000-4000-8000-000000000000', 'k')))
      .rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
  });
});

describe('races', () => {
  it('approve vs expiry at the boundary: exactly one wins', async () => {
    for (let round = 0; round < 3; round++) {
      const { customer, product, order } = await placeOrder(deps, { coupon: true });
      await setExpiresIn(testDb.db, order.id, 200);
      await new Promise((resolve) => setTimeout(resolve, 200));
      const results = await Promise.allSettled([
        pay(customer.id, order.id, 'approved', 'k1'),
        expireOrder(deps, { orderId: order.id }),
      ]);
      expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);

      const final = await orderRow(testDb.db, order.id);
      const events = await eventTypes(testDb.db, order.id);
      const attempts = await attemptsOf(order.id);
      expect(attempts).toHaveLength(1);
      if (final.payment_status === 'paid') {
        expect(final.order_status).toBe('confirmed');
        expect(events).not.toContain('order_expired');
        expect(attempts[0]?.late).toBe(false);
        expect(await stockOf(testDb.db, product.id)).toBe(8);
        expect(await couponStatus(testDb.db, order.id)).toBe('redeemed');
      } else {
        expect([final.order_status, final.payment_status]).toEqual(['cancelled', 'refund_pending']);
        expect(events).toEqual(['order_created', 'order_expired', 'payment_approved_late', 'refund_requested']);
        expect(attempts[0]?.late).toBe(true);
        expect(await stockOf(testDb.db, product.id)).toBe(10);
        expect(await couponStatus(testDb.db, order.id)).toBe('released');
      }
      expect(events.includes('payment_approved') && events.includes('order_expired')).toBe(false);
    }
  });

  it('cancel vs approve: exactly one wins', async () => {
    for (let round = 0; round < 3; round++) {
      const { customer, product, order } = await placeOrder(deps);
      const [paid, cancelled] = await Promise.allSettled([
        pay(customer.id, order.id, 'approved', 'k1'),
        cancelOrder(deps, { customerId: customer.id, orderId: order.id }),
      ]);
      expect(paid.status).toBe('fulfilled');
      const final = await orderRow(testDb.db, order.id);
      const events = await eventTypes(testDb.db, order.id);
      const counters = await customerRow(testDb.db, customer.id);
      if (cancelled.status === 'rejected') {
        expect(cancelled.reason).toMatchObject({ code: 'INVALID_TRANSITION' });
        expect([final.order_status, final.payment_status]).toEqual(['confirmed', 'paid']);
        expect(events).not.toContain('order_cancelled');
        expect(counters).toMatchObject({ completed_orders_count: 1, abandoned_orders_count: 0 });
        expect(await stockOf(testDb.db, product.id)).toBe(8);
      } else {
        // cancel won → the approval that still arrived is a late payment and is refunded automatically
        expect([final.order_status, final.payment_status]).toEqual(['cancelled', 'refund_pending']);
        expect(events).toEqual(['order_created', 'order_cancelled', 'payment_approved_late', 'refund_requested']);
        expect(counters).toMatchObject({ completed_orders_count: 0, abandoned_orders_count: 1 });
        expect(await stockOf(testDb.db, product.id)).toBe(10);
      }
    }
  });
});
