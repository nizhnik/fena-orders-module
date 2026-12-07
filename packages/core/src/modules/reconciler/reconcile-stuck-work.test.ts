import type { PgBoss } from 'pg-boss';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, startTestDb, type TestDb } from '../../../test/db.js';
import { createTestDeps } from '../../../test/deps.js';
import { createCustomer, createOrderFixture, createProduct } from '../../../test/factories.js';
import type { Deps } from '../../shared/deps.js';
import { withTransaction } from '../../shared/transaction.js';
import { sendNotification } from '../notifications/use-cases/send-notification.js';
import { processRefund } from '../refunds/use-cases/process-refund.js';
import { reconcileStuckWork } from './reconcile-stuck-work.js';

let testDb: TestDb;
let deps: Deps & { boss: PgBoss };
let refundCalls = 0;
let mailCalls = 0;

beforeAll(async () => {
  testDb = await startTestDb();
  deps = await createTestDeps(testDb.db, testDb.url, {
    refundProvider: { refund: async () => { refundCalls++; return { providerReference: 'ref' }; } },
    mailer: { send: async () => { mailCalls++; } },
  });
});
afterAll(async () => {
  await deps.boss.stop();
  await testDb.stop();
});
beforeEach(async () => {
  await resetDb(testDb.db);
  await sql`DELETE FROM pgboss.job`.execute(testDb.db);
  refundCalls = 0;
  mailCalls = 0;
});

async function refundPendingOrder() {
  const customer = await createCustomer(testDb.db);
  const product = await createProduct(testDb.db);
  return createOrderFixture(testDb.db, {
    customerId: customer.id, orderStatus: 'confirmed', paymentStatus: 'refund_pending',
    lines: [{ productId: product.id, quantity: 1, unitPriceMinor: 1000 }],
  });
}

/** Inserts a refund / notification whose last activity was `minutesAgo` minutes ago (by DB now()). */
async function stuckRefund(orderId: string, minutesAgo: number) {
  return testDb.db.insertInto('refunds').values({
    order_id: orderId, amount_minor: 1200, status: 'pending',
    updated_at: sql`now() - make_interval(mins => ${minutesAgo})`,
  }).returning('id').executeTakeFirstOrThrow();
}
async function stuckNotification(orderId: string, minutesAgo: number, status: 'queued' | 'sent' = 'queued') {
  return testDb.db.insertInto('notifications').values({
    order_id: orderId, type: 'order_confirmation', status,
    updated_at: sql`now() - make_interval(mins => ${minutesAgo})`,
  }).returning('id').executeTakeFirstOrThrow();
}
const jobsFor = async (name: string) =>
  (await sql<{ id: string }>`SELECT coalesce(data->>'refundId', data->>'notificationId') AS id
    FROM pgboss.job WHERE name = ${name}`.execute(testDb.db)).rows.map((r) => r.id);

describe('reconcileStuckWork (M3/M4)', () => {
  it('re-enqueues refunds pending and notifications queued for longer than the threshold, and only those', async () => {
    const stuck = await refundPendingOrder();
    const fresh = await refundPendingOrder();
    const oldRefund = await stuckRefund(stuck.id, 11);
    await stuckRefund(fresh.id, 2);
    const oldNote = await stuckNotification(stuck.id, 11);
    await stuckNotification(fresh.id, 2);
    const sentOrder = await refundPendingOrder();
    await stuckNotification(sentOrder.id, 60, 'sent');

    expect(await reconcileStuckWork(deps)).toEqual({ refunds: 1, notifications: 1 });
    expect(await jobsFor('refund.process')).toEqual([oldRefund.id]);
    expect(await jobsFor('notification.send')).toEqual([oldNote.id]);
  });

  it('duplicates are harmless: the queued notification job dedupes, and a finished refund is skipped', async () => {
    const order = await refundPendingOrder();
    const refund = await stuckRefund(order.id, 30);
    const note = await stuckNotification(order.id, 30);
    // The original jobs still exist (e.g. delayed): the reconciler's sends must not double the work.
    await withTransaction(deps.db, async (trx) => {
      await deps.queue.send(trx, 'refund.process', { refundId: refund.id });
      await deps.queue.send(trx, 'notification.send', { notificationId: note.id });
    });
    expect(await reconcileStuckWork(deps)).toEqual({ refunds: 1, notifications: 1 });
    expect(await reconcileStuckWork(deps)).toEqual({ refunds: 0, notifications: 0 });
    expect(await jobsFor('notification.send')).toEqual([note.id]);
    expect(await jobsFor('refund.process')).toEqual([refund.id, refund.id]);

    expect(await processRefund(deps, { refundId: refund.id })).toBe('succeeded');
    expect(await processRefund(deps, { refundId: refund.id })).toBe('skipped');
    expect(await sendNotification(deps, { notificationId: note.id })).toBe('sent');
    expect(await sendNotification(deps, { notificationId: note.id })).toBe('skipped');
    expect([refundCalls, mailCalls]).toEqual([1, 1]);
    expect(await reconcileStuckWork(deps)).toEqual({ refunds: 0, notifications: 0 });
  });

  it('an attempt in progress counts as activity: a just-claimed refund is not re-enqueued', async () => {
    const order = await refundPendingOrder();
    const refund = await stuckRefund(order.id, 30);
    const slow: Deps = { ...deps, refundProvider: { refund: async () => { throw new Error('provider down'); } } };
    await expect(processRefund(slow, { refundId: refund.id })).rejects.toThrow('provider down');
    expect(await reconcileStuckWork(deps)).toEqual({ refunds: 0, notifications: 0 });
  });

  it('skips a row another transaction holds (a claim in progress) instead of re-enqueueing or waiting for it', async () => {
    const order = await refundPendingOrder();
    const refund = await stuckRefund(order.id, 30);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    let locked: () => void = () => undefined;
    const isLocked = new Promise<void>((resolve) => { locked = resolve; });
    const claim = withTransaction(testDb.db, async (trx) => {
      await trx.selectFrom('refunds').select('id').where('id', '=', refund.id).forUpdate().execute();
      locked();
      await held;
    });
    await isLocked;
    const outcome = await Promise.race([
      reconcileStuckWork(deps),
      new Promise<'blocked'>((resolve) => setTimeout(() => resolve('blocked'), 2000)),
    ]);
    release();
    await claim;
    expect(outcome).toEqual({ refunds: 0, notifications: 0 });
    expect(await jobsFor('refund.process')).toEqual([]);
  });
});
