import type { PgBoss } from 'pg-boss';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, startTestDb, type TestDb } from '../../../../test/db.js';
import { createTestDeps } from '../../../../test/deps.js';
import { createCustomer, createOrderFixture, createProduct } from '../../../../test/factories.js';
import { eventTypes, jobCount, orderRow } from '../../../../test/place-order.js';
import type { Deps } from '../../../shared/deps.js';
import type { RefundProvider } from '../../../shared/ports.js';
import { failRefund } from './fail-refund.js';
import { processRefund } from './process-refund.js';
import { requestRefund } from './request-refund.js';

let testDb: TestDb;
let deps: Deps & { boss: PgBoss };
/** Every refund id the provider was asked to refund (its idempotency reference). */
let calls: string[] = [];
let behaviour: 'ok' | 'fail' | 'hang' = 'ok';
let release: (() => void) | null = null;

const provider: RefundProvider = {
  refund: async ({ refundId }) => {
    calls.push(refundId);
    if (behaviour === 'fail') throw new Error('provider down');
    if (behaviour === 'hang') await new Promise<void>((resolve) => { release = resolve; });
    return { providerReference: `ref-${refundId}` };
  },
};

beforeAll(async () => {
  testDb = await startTestDb();
  deps = await createTestDeps(testDb.db, testDb.url, { refundProvider: provider });
});
afterAll(async () => {
  await deps.boss.stop();
  await testDb.stop();
});
beforeEach(async () => {
  await resetDb(testDb.db);
  await sql`DELETE FROM pgboss.job`.execute(testDb.db);
  calls = [];
  behaviour = 'ok';
  release = null;
});

async function paidOrder() {
  const customer = await createCustomer(testDb.db);
  const product = await createProduct(testDb.db);
  const order = await createOrderFixture(testDb.db, {
    customerId: customer.id, orderStatus: 'confirmed', paymentStatus: 'paid',
    lines: [{ productId: product.id, quantity: 1, unitPriceMinor: 1000 }],
  });
  return { customer, order };
}

const refundsOf = (orderId: string) =>
  testDb.db.selectFrom('refunds').selectAll().where('order_id', '=', orderId).execute();
const refundJobIds = async () =>
  (await sql<{ id: string }>`SELECT data->>'refundId' AS id FROM pgboss.job WHERE name = 'refund.process'`
    .execute(testDb.db)).rows.map((r) => r.id);

/** Request → one failing attempt → DLQ: the order ends in refund_failed with one failed refund. */
async function failedRefund() {
  const { customer, order } = await paidOrder();
  await requestRefund(deps, { customerId: customer.id, orderId: order.id });
  const [refund] = await refundsOf(order.id);
  behaviour = 'fail';
  await expect(processRefund(deps, { refundId: refund!.id })).rejects.toThrow('provider down');
  await failRefund(deps, { refundId: refund!.id, error: 'gave up' });
  behaviour = 'ok';
  return { customer, order, refundId: refund!.id };
}

describe('retry refund (I1)', () => {
  it('re-opens the same refund: same id, one row, same provider idempotency reference', async () => {
    const { customer, order, refundId } = await failedRefund();
    await sql`DELETE FROM pgboss.job`.execute(testDb.db);

    const detail = await requestRefund(deps, { customerId: customer.id, orderId: order.id });
    expect(detail).toMatchObject({ paymentStatus: 'refund_pending', allowedActions: [] });
    const refunds = await refundsOf(order.id);
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({ id: refundId, status: 'pending', attempts: 1, failure_reason: null });
    expect(await refundJobIds()).toEqual([refundId]);

    expect(await processRefund(deps, { refundId })).toBe('succeeded');
    expect(calls).toEqual([refundId, refundId]);
    expect(await refundsOf(order.id)).toMatchObject([{ id: refundId, status: 'succeeded', attempts: 2 }]);
    expect(await orderRow(testDb.db, order.id)).toMatchObject({ order_status: 'cancelled', payment_status: 'refunded' });
    expect(await eventTypes(testDb.db, order.id)).toEqual([
      'refund_requested', 'refund_failed', 'refund_requested', 'refund_succeeded', 'notification_queued',
    ]);
  });

  it('a late provider success after the DLQ marks the order refunded and queues one refund email', async () => {
    const { customer, order } = await paidOrder();
    await requestRefund(deps, { customerId: customer.id, orderId: order.id });
    const [refund] = await refundsOf(order.id);
    behaviour = 'hang';
    const inFlight = processRefund(deps, { refundId: refund!.id });
    await expect.poll(() => release !== null).toBe(true);
    await failRefund(deps, { refundId: refund!.id, error: 'job expired' });
    expect(await orderRow(testDb.db, order.id)).toMatchObject({ payment_status: 'refund_failed' });

    release!();
    expect(await inFlight).toBe('succeeded');
    expect(await refundsOf(order.id)).toMatchObject([{ status: 'succeeded', failure_reason: null }]);
    expect(await orderRow(testDb.db, order.id)).toMatchObject({ order_status: 'cancelled', payment_status: 'refunded' });
    const notifications = await testDb.db.selectFrom('notifications').selectAll().where('order_id', '=', order.id).execute();
    expect(notifications).toMatchObject([{ type: 'refund_confirmation', status: 'queued' }]);
    expect(await jobCount(testDb.db, 'notification.send')).toBe(1);
    expect(await processRefund(deps, { refundId: refund!.id })).toBe('skipped');
    expect(calls).toHaveLength(1);
  });

  it('a hung provider call is cut off by the provider timeout and the refund stays pending for a retry', async () => {
    const { customer, order } = await paidOrder();
    await requestRefund(deps, { customerId: customer.id, orderId: order.id });
    const [refund] = await refundsOf(order.id);
    behaviour = 'hang';
    const short: Deps = { ...deps, config: { ...deps.config, providerTimeoutMs: 50 } };
    await expect(processRefund(short, { refundId: refund!.id })).rejects.toThrow(/timed out after 50ms/);
    expect((await refundsOf(order.id))[0]).toMatchObject({ status: 'pending', attempts: 1 });
    expect((await refundsOf(order.id))[0]?.failure_reason).toMatch(/timed out/);
    release!();
  });
});
