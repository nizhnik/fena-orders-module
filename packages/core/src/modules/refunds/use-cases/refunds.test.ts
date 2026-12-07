import type { PgBoss } from 'pg-boss';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, startTestDb, type TestDb } from '../../../../test/db.js';
import { createTestDeps } from '../../../../test/deps.js';
import { createCustomer, createOrderFixture, createProduct } from '../../../../test/factories.js';
import type { Deps } from '../../../shared/deps.js';
import { loadOrderDetail } from '../../orders/orders.repository.js';
import { createSimulatedRefundProvider } from '../refund-provider.js';
import { failRefund } from './fail-refund.js';
import { processRefund } from './process-refund.js';
import { requestRefund } from './request-refund.js';

let testDb: TestDb;
let deps: Deps & { boss: PgBoss };
let providerFails = false;

beforeAll(async () => {
  testDb = await startTestDb();
  deps = await createTestDeps(testDb.db, testDb.url, {
    refundProvider: {
      refund: async () => {
        if (providerFails) throw new Error('provider down');
        return { providerReference: 'ref-1' };
      },
    },
  });
});
afterAll(async () => {
  await deps.boss.stop();
  await testDb.stop();
});
beforeEach(async () => {
  await resetDb(testDb.db);
  await sql`DELETE FROM pgboss.job`.execute(testDb.db);
  providerFails = false;
});

async function setup(paymentStatus: 'paid' | 'awaiting' = 'paid') {
  const customer = await createCustomer(testDb.db);
  const product = await createProduct(testDb.db, { in_stock: 10 });
  const order = await createOrderFixture(testDb.db, {
    customerId: customer.id,
    orderStatus: paymentStatus === 'paid' ? 'confirmed' : 'pending',
    paymentStatus,
    lines: [{ productId: product.id, quantity: 2, unitPriceMinor: 1000 }],
  });
  return { customer, product, order };
}

const jobCount = async (name: string) =>
  Number((await sql<{ n: string }>`SELECT count(*) AS n FROM pgboss.job WHERE name = ${name}`.execute(testDb.db)).rows[0]?.n);
const refundsOf = (orderId: string) =>
  testDb.db.selectFrom('refunds').selectAll().where('order_id', '=', orderId).orderBy('requested_at').execute();
const orderOf = (id: string) => testDb.db.selectFrom('orders').selectAll().where('id', '=', id).executeTakeFirstOrThrow();

describe('requestRefund', () => {
  it('moves a paid order to refund_pending with a pending refund and a queued job', async () => {
    const { customer, order } = await setup();
    const detail = await requestRefund(deps, { customerId: customer.id, orderId: order.id });
    expect(detail.paymentStatus).toBe('refund_pending');
    const [refund] = await refundsOf(order.id);
    expect(refund).toMatchObject({ status: 'pending', amount_minor: order.total_minor, attempts: 0 });
    expect(await jobCount('refund.process')).toBe(1);
    await expect(requestRefund(deps, { customerId: customer.id, orderId: order.id }))
      .rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
  });

  it('rejects pending/awaiting orders and other customers', async () => {
    const { customer, order } = await setup('awaiting');
    await expect(requestRefund(deps, { customerId: customer.id, orderId: order.id }))
      .rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    await expect(requestRefund(deps, { customerId: 'other', orderId: order.id }))
      .rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    expect(await refundsOf(order.id)).toHaveLength(0);
  });

  it('rejects a £0 order: nothing was paid, so there is nothing to refund', async () => {
    const customer = await createCustomer(testDb.db);
    const product = await createProduct(testDb.db);
    const order = await createOrderFixture(testDb.db, {
      customerId: customer.id, orderStatus: 'confirmed', paymentStatus: 'paid',
      lines: [{ productId: product.id, quantity: 1, unitPriceMinor: 0 }],
    });
    expect(order.total_minor).toBe(0);
    await expect(requestRefund(deps, { customerId: customer.id, orderId: order.id }))
      .rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    expect(await refundsOf(order.id)).toHaveLength(0);
    expect(await orderOf(order.id)).toMatchObject({ payment_status: 'paid' });
  });
});

describe('processRefund', () => {
  it('succeeds: refund succeeded, order cancelled/refunded, confirmation queued, counters and stock untouched', async () => {
    const { customer, product, order } = await setup();
    await requestRefund(deps, { customerId: customer.id, orderId: order.id });
    const [refund] = await refundsOf(order.id);
    const before = await testDb.db.selectFrom('customers').selectAll().where('id', '=', customer.id).executeTakeFirstOrThrow();
    const stockBefore = (await testDb.db.selectFrom('products').selectAll().where('id', '=', product.id).executeTakeFirstOrThrow()).in_stock;

    expect(await processRefund(deps, { refundId: refund!.id })).toBe('succeeded');
    expect(await refundsOf(order.id)).toMatchObject([{ status: 'succeeded', attempts: 1, provider_reference: 'ref-1' }]);
    expect((await refundsOf(order.id))[0]?.completed_at).not.toBeNull();
    expect(await orderOf(order.id)).toMatchObject({ order_status: 'cancelled', payment_status: 'refunded' });
    const n = await testDb.db.selectFrom('notifications').selectAll().where('order_id', '=', order.id).execute();
    expect(n).toMatchObject([{ type: 'refund_confirmation', status: 'queued' }]);
    const after = await testDb.db.selectFrom('customers').selectAll().where('id', '=', customer.id).executeTakeFirstOrThrow();
    expect(after.completed_orders_count).toBe(before.completed_orders_count);
    expect((await testDb.db.selectFrom('products').selectAll().where('id', '=', product.id).executeTakeFirstOrThrow()).in_stock).toBe(stockBefore);
    expect(await processRefund(deps, { refundId: refund!.id })).toBe('skipped');
  });

  it('on provider error keeps the refund pending, counts the attempt, stores the reason and rethrows', async () => {
    const { customer, order } = await setup();
    await requestRefund(deps, { customerId: customer.id, orderId: order.id });
    const [refund] = await refundsOf(order.id);
    providerFails = true;
    await expect(processRefund(deps, { refundId: refund!.id })).rejects.toThrow('provider down');
    expect((await refundsOf(order.id))[0]).toMatchObject({ status: 'pending', attempts: 1, failure_reason: 'provider down' });
    expect(await orderOf(order.id)).toMatchObject({ payment_status: 'refund_pending' });
  });
});

describe('failRefund', () => {
  it('marks failed, sets refund_failed, offers retry; a retry re-opens the same refund', async () => {
    const { customer, order } = await setup();
    await requestRefund(deps, { customerId: customer.id, orderId: order.id });
    const [refund] = await refundsOf(order.id);
    await failRefund(deps, { refundId: refund!.id, error: 'gave up' });
    expect((await refundsOf(order.id))[0]).toMatchObject({ status: 'failed', failure_reason: 'gave up' });
    const retry = await requestRefund(deps, { customerId: customer.id, orderId: order.id });
    expect(retry.paymentStatus).toBe('refund_pending');
    expect(await refundsOf(order.id)).toMatchObject([{ id: refund!.id, status: 'pending' }]);
    const events = await testDb.db.selectFrom('order_events').select('type').where('order_id', '=', order.id).orderBy('id').execute();
    expect(events.map((e) => e.type)).toEqual(['refund_requested', 'refund_failed', 'refund_requested']);
  });

  it('masks email addresses in the stored reason and the refund_failed event (M5)', async () => {
    const { customer, order } = await setup();
    await requestRefund(deps, { customerId: customer.id, orderId: order.id });
    const [refund] = await refundsOf(order.id);
    await failRefund(deps, { refundId: refund!.id, error: `account of ${customer.email} closed` });
    expect((await refundsOf(order.id))[0]?.failure_reason).toBe('account of [email] closed');
    const detail = await loadOrderDetail(testDb.db, { orderId: order.id, now: new Date() });
    expect(JSON.stringify(detail)).not.toContain(customer.email);
  });

  it('exposes retry_refund after failure', async () => {
    const { customer, order } = await setup();
    await requestRefund(deps, { customerId: customer.id, orderId: order.id });
    const [refund] = await refundsOf(order.id);
    await failRefund(deps, { refundId: refund!.id, error: 'x' });
    const detail = await loadOrderDetail(testDb.db, { orderId: order.id, now: new Date() });
    expect(detail.paymentStatus).toBe('refund_failed');
    expect(detail.allowedActions).toContain('retry_refund');
  });

  it('is a no-op when the refund already succeeded', async () => {
    const { customer, order } = await setup();
    await requestRefund(deps, { customerId: customer.id, orderId: order.id });
    const [refund] = await refundsOf(order.id);
    await processRefund(deps, { refundId: refund!.id });
    await failRefund(deps, { refundId: refund!.id, error: 'late' });
    expect((await refundsOf(order.id))[0]?.status).toBe('succeeded');
    expect(await orderOf(order.id)).toMatchObject({ payment_status: 'refunded' });
  });
});

describe('createSimulatedRefundProvider', () => {
  const input = { refundId: 'r', amountMinor: 100, currency: 'GBP' } as const;
  it('throws when random is below the rate, else returns a sim_ref_ reference', async () => {
    const failing = createSimulatedRefundProvider(async () => 0.5, () => 0.4);
    await expect(failing.refund(input)).rejects.toThrow('Simulated refund provider failure');
    const ok = createSimulatedRefundProvider(async () => 0.5, () => 0.5);
    expect((await ok.refund(input)).providerReference).toMatch(/^sim_ref_[0-9a-f-]{36}$/);
  });
});
