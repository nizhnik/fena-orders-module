import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestDb, type TestDb } from '../../test/db.js';
import { createTestDeps } from '../../test/deps.js';
import type { Deps } from './deps.js';
import { ensureQueues } from './queue.js';
import { withTransaction } from './transaction.js';

let testDb: TestDb;
let deps: Deps & { boss: PgBoss };

beforeAll(async () => {
  testDb = await startTestDb();
  deps = await createTestDeps(testDb.db, testDb.url);
}, 120_000);

afterAll(async () => {
  await deps.boss.stop();
  await testDb.stop();
});

beforeEach(async () => {
  await sql`DELETE FROM pgboss.job`.execute(testDb.db);
});

const jobsFor = (orderId: string) =>
  sql<{ name: string; start_after: Date }>`
    SELECT name, start_after FROM pgboss.job WHERE data->>'orderId' = ${orderId}`.execute(testDb.db);

describe('queue.send in transaction', () => {
  it('inserts the job when the transaction commits', async () => {
    const orderId = randomUUID();
    await withTransaction(testDb.db, (trx) => deps.queue.send(trx, 'order.expire', { orderId }));
    const { rows } = await jobsFor(orderId);
    expect(rows.map((r) => r.name)).toEqual(['order.expire']);
  });

  it('inserts nothing when the transaction rolls back', async () => {
    const orderId = randomUUID();
    await expect(
      withTransaction(testDb.db, async (trx) => {
        await deps.queue.send(trx, 'order.expire', { orderId });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect((await jobsFor(orderId)).rows).toHaveLength(0);
  });

  it('stores startAfter', async () => {
    const orderId = randomUUID();
    const startAfter = new Date(Date.now() + 10 * 60_000);
    await withTransaction(testDb.db, (trx) => deps.queue.send(trx, 'order.expire', { orderId }, { startAfter }));
    const { rows } = await jobsFor(orderId);
    expect(Math.abs(rows[0]!.start_after.getTime() - startAfter.getTime())).toBeLessThan(1000);
  });

  it('keeps one queued order.expire job per singletonKey', async () => {
    const orderId = randomUUID();
    const send = () =>
      withTransaction(testDb.db, (trx) => deps.queue.send(trx, 'order.expire', { orderId }, { singletonKey: orderId }));
    await send();
    await send();
    expect((await jobsFor(orderId)).rows).toHaveLength(1);
  });

  it('does not collide different orders without an explicit key', async () => {
    const a = randomUUID();
    const b = randomUUID();
    await withTransaction(testDb.db, async (trx) => {
      await deps.queue.send(trx, 'order.expire', { orderId: a });
      await deps.queue.send(trx, 'order.expire', { orderId: b });
    });
    expect((await jobsFor(a)).rows).toHaveLength(1);
    expect((await jobsFor(b)).rows).toHaveLength(1);
  });

  describe('notification.send dedupe', () => {
    const sendNotification = (notificationId: string) =>
      withTransaction(testDb.db, (trx) => deps.queue.send(trx, 'notification.send', { notificationId }));
    const countFor = async (notificationId: string) =>
      (
        await sql<{ id: string }>`
          SELECT id FROM pgboss.job WHERE data->>'notificationId' = ${notificationId}`.execute(testDb.db)
      ).rows.length;

    it('keeps one queued job for the same notificationId', async () => {
      const id = randomUUID();
      await sendNotification(id);
      await sendNotification(id);
      expect(await countFor(id)).toBe(1);
    });

    it('queues one job per distinct notificationId', async () => {
      const a = randomUUID();
      const b = randomUUID();
      await sendNotification(a);
      await sendNotification(b);
      expect(await countFor(a)).toBe(1);
      expect(await countFor(b)).toBe(1);
    });

    it('accepts a new job once the previous one has completed', async () => {
      const id = randomUUID();
      await sendNotification(id);
      await sql`UPDATE pgboss.job SET state = 'completed' WHERE data->>'notificationId' = ${id}`.execute(testDb.db);
      await sendNotification(id);
      expect(await countFor(id)).toBe(2);
    });
  });
});

describe('ensureQueues', () => {
  it('applies changed options to a queue that already exists', async () => {
    await ensureQueues(deps.boss, { 'refund.process': { retryLimit: 2 } });
    expect((await deps.boss.getQueue('refund.process'))?.retryLimit).toBe(2);
    await ensureQueues(deps.boss);
    expect((await deps.boss.getQueue('refund.process'))?.retryLimit).toBe(5);
  });
});

describe('dead-letter queues', () => {
  it.each(['notification.send.dlq', 'refund.process.dlq'] as const)(
    '%s retries with backoff so a short DB outage cannot strand a refund or notification',
    async (name) => {
      expect(await deps.boss.getQueue(name)).toMatchObject({
        retryLimit: 10, retryDelay: 10, retryBackoff: true, retryDelayMax: 300,
      });
    },
  );
});
