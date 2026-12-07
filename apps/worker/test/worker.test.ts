import { sql } from 'kysely';
import type { PgBoss } from 'pg-boss';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { QUEUES, withTransaction, type Deps } from '@fena/core';
import {
  createTestDeps, orderRow, placeOrder, resetDb, setExpiresIn, startTestDb, stockOf, type TestDb,
} from '@fena/core/testing';
import { registerQueues } from '../src/register-queues.js';
import { purgeIdempotencyKeys } from '../src/handlers/purge-idempotency-keys.js';
import { handleReconcile } from '../src/handlers/reconcile.js';

const OVERRIDES = {
  'notification.send': { retryDelay: 1, retryLimit: 2 },
  'refund.process': { retryDelay: 1, retryLimit: 1 },
} as const;

let testDb: TestDb;
let base: Deps & { boss: PgBoss };

beforeAll(async () => {
  testDb = await startTestDb();
  base = await createTestDeps(testDb.db, testDb.url);
}, 120_000);

afterAll(async () => {
  await base.boss.stop();
  await testDb.stop();
});

beforeEach(async () => {
  await resetDb(testDb.db);
  await sql`DELETE FROM pgboss.job`.execute(testDb.db);
});

/** Each test registers workers with its own deps, so stop them all afterwards. */
afterEach(async () => {
  for (const name of Object.values(QUEUES)) await base.boss.offWork(name);
});

async function waitFor<T>(fn: () => Promise<T | undefined | false>, timeoutMs = 15_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`waitFor timed out after ${timeoutMs}ms`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

async function queueNotification(deps: Deps, orderId: string): Promise<string> {
  return withTransaction(deps.db, async (trx) => {
    const { id } = await trx.insertInto('notifications')
      .values({ order_id: orderId, type: 'order_confirmation', status: 'queued' })
      .returning('id').executeTakeFirstOrThrow();
    await deps.queue.send(trx, 'notification.send', { notificationId: id });
    return id;
  });
}

const notification = (id: string) =>
  testDb.db.selectFrom('notifications').selectAll().where('id', '=', id).executeTakeFirstOrThrow();

describe('worker handlers', () => {
  it('expires an overdue order through the order.expire job', async () => {
    const { order, product } = await placeOrder(base);
    await setExpiresIn(testDb.db, order.id, -1000);
    await sql`UPDATE pgboss.job SET start_after = now() WHERE name = 'order.expire'`.execute(testDb.db);
    await registerQueues(base.boss, base, OVERRIDES);
    await waitFor(async () => (await orderRow(testDb.db, order.id)).payment_status === 'expired');
    expect(await stockOf(testDb.db, product.id)).toBe(10);
  });

  it('retries a failing mailer until the notification is sent', async () => {
    const { order } = await placeOrder(base);
    let calls = 0;
    const mailer = { send: async () => { if (++calls <= 2) throw new Error('smtp down'); } };
    const id = await queueNotification(base, order.id);
    await registerQueues(base.boss, { ...base, mailer }, OVERRIDES);
    const sent = await waitFor(async () => {
      const n = await notification(id);
      return n.status === 'sent' ? n : undefined;
    });
    expect(sent.attempts).toBe(3);
  });

  it('marks the notification failed via the DLQ once retries are exhausted', async () => {
    const { order } = await placeOrder(base);
    const mailer = { send: async () => { throw new Error('smtp down for <ann@example.com>'); } };
    const id = await queueNotification(base, order.id);
    await registerQueues(base.boss, { ...base, mailer }, { 'notification.send': { retryDelay: 1, retryLimit: 1 } });
    const failed = await waitFor(async () => {
      const n = await notification(id);
      return n.status === 'failed' ? n : undefined;
    });
    expect(failed.last_error).toBe('smtp down for <[email]>');
  });
});

describe('purgeIdempotencyKeys', () => {
  it('deletes keys older than 24h and keeps recent ones', async () => {
    await sql`INSERT INTO idempotency_keys (scope, key, request_hash, created_at) VALUES
      ('s', 'old', 'h', now() - interval '25 hours'), ('s', 'recent', 'h', now() - interval '1 hour')`
      .execute(testDb.db);
    expect(await purgeIdempotencyKeys(base)).toBe(1);
    const keys = await testDb.db.selectFrom('idempotency_keys').select('key').execute();
    expect(keys.map((k) => k.key)).toEqual(['recent']);
  });
});

describe('handleReconcile', () => {
  it('re-enqueues a notification left queued without a job for longer than the threshold', async () => {
    const { order } = await placeOrder(base);
    const { id } = await testDb.db.insertInto('notifications').values({
      order_id: order.id, type: 'order_confirmation', status: 'queued', updated_at: sql`now() - interval '15 minutes'`,
    }).returning('id').executeTakeFirstOrThrow();
    await handleReconcile(base);
    const { rows } = await sql<{ id: string }>`
      SELECT data->>'notificationId' AS id FROM pgboss.job WHERE name = 'notification.send'`.execute(testDb.db);
    expect(rows).toEqual([{ id }]);
  });

  it('is scheduled every 5 minutes by registerQueues', async () => {
    await registerQueues(base.boss, base, OVERRIDES);
    const schedules = await base.boss.getSchedules();
    expect(schedules).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: QUEUES.reconcile, cron: '*/5 * * * *' }),
    ]));
  });
});
