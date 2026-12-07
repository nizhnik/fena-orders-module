import type { PgBoss } from 'pg-boss';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, startTestDb, type TestDb } from '../../../../test/db.js';
import { createTestDeps } from '../../../../test/deps.js';
import {
  couponStatus, customerRow, eventTypes, jobCount, placeOrder, setExpiresIn, stockOf,
} from '../../../../test/place-order.js';
import type { Deps } from '../../../shared/deps.js';
import { loadOrderDetail } from '../../orders/orders.repository.js';
import { cancelOrder } from '../../orders/use-cases/cancel-order.js';
import { expireOrder } from '../../orders/use-cases/expire-order.js';
import { recordPaymentOutcome } from './record-payment-outcome.js';

/**
 * The late path: a provider approval delivered after expiry/cancellation (webhook, or the dev
 * "Simulate late approval" tool) is recorded and refunded automatically. The customer endpoint
 * (attemptPayment) refuses such approvals instead — see payments.test.ts.
 */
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

const refundsOf = (orderId: string) =>
  testDb.db.selectFrom('refunds').selectAll().where('order_id', '=', orderId).execute();
const lateApproval = (orderId: string, key: string, requestId?: string) => recordPaymentOutcome(deps, {
  orderId, outcome: 'approved', providerReference: 'late-ref', declineReason: null, idempotencyKey: key, requestId,
});
const detailOf = (orderId: string) => loadOrderDetail(testDb.db, { orderId, now: new Date() });

describe('recordPaymentOutcome late path', () => {
  it('approval delivered after expires_at (expiry not run) → expired, late approval, auto-refund', async () => {
    const { customer, product, order } = await placeOrder(deps, { coupon: true });
    await setExpiresIn(testDb.db, order.id, -1000);

    await lateApproval(order.id, 'k1', 'req-late');
    const detail = await detailOf(order.id);
    expect(detail).toMatchObject({ orderStatus: 'cancelled', paymentStatus: 'refund_pending' });
    expect(detail.paidAt).not.toBeNull();
    expect(detail.paymentAttempts).toEqual([expect.objectContaining({ outcome: 'approved', late: true })]);
    expect(await refundsOf(order.id)).toEqual([expect.objectContaining({ status: 'pending', amount_minor: order.totalMinor })]);
    const { rows } = await sql<{ request_id: string }>`
      SELECT data->>'requestId' AS request_id FROM pgboss.job WHERE name = 'refund.process'`.execute(testDb.db);
    expect(rows).toEqual([{ request_id: 'req-late' }]);
    expect(await stockOf(testDb.db, product.id)).toBe(10);
    expect(await couponStatus(testDb.db, order.id)).toBe('released');
    expect(await customerRow(testDb.db, customer.id)).toMatchObject({ abandoned_orders_count: 1, completed_orders_count: 0 });
    expect(await eventTypes(testDb.db, order.id)).toEqual([
      'order_created', 'order_expired', 'payment_approved_late', 'refund_requested',
    ]);
    expect(await expireOrder(deps, { orderId: order.id })).toBe('skipped');
  });

  it('approval on an already expired order → late path, stock not released twice', async () => {
    const { customer, product, order } = await placeOrder(deps);
    await setExpiresIn(testDb.db, order.id, -1000);
    expect(await expireOrder(deps, { orderId: order.id })).toBe('expired');

    await lateApproval(order.id, 'k1');
    expect(await detailOf(order.id)).toMatchObject({ orderStatus: 'cancelled', paymentStatus: 'refund_pending' });
    expect(await stockOf(testDb.db, product.id)).toBe(10);
    expect((await customerRow(testDb.db, customer.id)).abandoned_orders_count).toBe(1);
  });

  it('approval on a customer-cancelled order → late path as well', async () => {
    const { customer, order } = await placeOrder(deps);
    await cancelOrder(deps, { customerId: customer.id, orderId: order.id });

    await lateApproval(order.id, 'k1');
    const detail = await detailOf(order.id);
    expect(detail).toMatchObject({ orderStatus: 'cancelled', paymentStatus: 'refund_pending' });
    expect(detail.paymentAttempts).toEqual([expect.objectContaining({ late: true })]);
    expect(await refundsOf(order.id)).toHaveLength(1);
    expect(await jobCount(testDb.db, 'refund.process')).toBe(1);
  });
});
