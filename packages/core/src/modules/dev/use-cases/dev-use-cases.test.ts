import type { PgBoss } from 'pg-boss';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, startTestDb, type TestDb } from '../../../../test/db.js';
import { createTestDeps } from '../../../../test/deps.js';
import { eventTypes, jobCount, orderRow, placeOrder, stockOf } from '../../../../test/place-order.js';
import type { Deps } from '../../../shared/deps.js';
import { attemptPayment } from '../../payments/use-cases/attempt-payment.js';
import { forceExpire } from './force-expire.js';
import { simulateLateApproval } from './simulate-late-approval.js';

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

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

describe('forceExpire', () => {
  it('expires an awaiting order now and releases its stock', async () => {
    const { product, order } = await placeOrder(deps);
    const detail = await forceExpire(deps, { orderId: order.id });
    expect(detail).toMatchObject({ orderStatus: 'cancelled', paymentStatus: 'expired' });
    expect(await stockOf(testDb.db, product.id)).toBe(10);
  });

  it('leaves a paid order untouched (expires_at unchanged)', async () => {
    const { customer, order } = await placeOrder(deps);
    await attemptPayment(deps, { customerId: customer.id, orderId: order.id, outcome: 'approved', idempotencyKey: 'k' });
    const before = await orderRow(testDb.db, order.id);
    const detail = await forceExpire(deps, { orderId: order.id });
    expect(detail).toMatchObject({ orderStatus: 'confirmed', paymentStatus: 'paid' });
    expect((await orderRow(testDb.db, order.id)).expires_at).toEqual(before.expires_at);
  });

  it('unknown or malformed order → ORDER_NOT_FOUND', async () => {
    await expect(forceExpire(deps, { orderId: UNKNOWN_ID })).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    await expect(forceExpire(deps, { orderId: 'x' })).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
  });
});

describe('simulateLateApproval', () => {
  it('awaiting order → expired first, approval recorded late, auto-refund queued', async () => {
    const { order } = await placeOrder(deps);
    const detail = await simulateLateApproval(deps, { orderId: order.id });
    expect(detail).toMatchObject({ orderStatus: 'cancelled', paymentStatus: 'refund_pending' });
    expect(detail.paymentAttempts).toEqual([expect.objectContaining({ outcome: 'approved', late: true })]);
    expect(await eventTypes(testDb.db, order.id)).toEqual([
      'order_created', 'order_expired', 'payment_approved_late', 'refund_requested',
    ]);
    expect(await jobCount(testDb.db, 'refund.process')).toBe(1);
  });

  it('each call is a distinct provider delivery (generated key); a second one on refund_pending is rejected', async () => {
    const { order } = await placeOrder(deps);
    await simulateLateApproval(deps, { orderId: order.id });
    await expect(simulateLateApproval(deps, { orderId: order.id })).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
  });

  it('unknown order → ORDER_NOT_FOUND', async () => {
    await expect(simulateLateApproval(deps, { orderId: UNKNOWN_ID })).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
  });
});
