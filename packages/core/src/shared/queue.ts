/*
 * Library verification (pg-boss 12.41.0, read from the installed type definitions):
 * - `send(name, data, options)` accepts `options.db: IDatabase` ({ executeSql(text, values) }), so the
 *   INSERT runs on the caller's connection, i.e. inside the caller's transaction.
 * - `fromKysely(trx)` is exported from the package root and wraps a Kysely transaction as IDatabase,
 *   so we use it instead of a hand-written adapter. It is per-call only (not the constructor `db`).
 * - Queue policies: `standard` does not dedupe on singletonKey; `short` allows one *queued* job per
 *   (name, singletonKey) (unique index on COALESCE(singleton_key,'') for state=created), with
 *   ON CONFLICT DO NOTHING, so a duplicate send is silently dropped.
 * Decision: `order.expire` uses policy `short` and Queue.send defaults its singletonKey to the orderId
 * (otherwise every keyless job would collide on the '' key). Other queues stay `standard`.
 */
import { PgBoss, fromKysely } from 'pg-boss';
import type { Trx } from '../db/database.js';
import type { Config } from './config.js';
import { QUEUES, type JobPayloads, type QueueName } from './queue-names.js';

export interface Queue {
  send<N extends keyof JobPayloads>(
    trx: Trx,
    name: N,
    data: JobPayloads[N],
    options?: { startAfter?: Date; singletonKey?: string },
  ): Promise<void>;
}

export type QueueOverrides = Partial<Record<QueueName, { retryLimit?: number; retryDelay?: number }>>;

export function createBoss(config: Config): PgBoss {
  return new PgBoss({ connectionString: config.databaseUrl, schema: 'pgboss' });
}

const RETRIED_WITH_DLQ = {
  retryLimit: 5,
  retryDelay: 5,
  retryBackoff: true,
  retryDelayMax: 300,
  expireInSeconds: 60,
};

/** Dead-letter queues are created first: a queue's deadLetter must already exist. */
const QUEUE_OPTIONS: ReadonlyArray<readonly [QueueName, Parameters<PgBoss['createQueue']>[1]]> = [
  [QUEUES.notificationSendDlq, {}],
  [QUEUES.refundProcessDlq, {}],
  [QUEUES.notificationSend, { ...RETRIED_WITH_DLQ, deadLetter: QUEUES.notificationSendDlq }],
  [QUEUES.refundProcess, { ...RETRIED_WITH_DLQ, deadLetter: QUEUES.refundProcessDlq }],
  [QUEUES.orderExpire, { policy: 'short', retryLimit: 5, retryBackoff: true }],
  [QUEUES.orderSweepExpired, {}],
  [QUEUES.purgeIdempotencyKeys, {}],
];

export async function ensureQueues(boss: PgBoss, overrides: QueueOverrides = {}): Promise<void> {
  for (const [name, options] of QUEUE_OPTIONS) {
    await boss.createQueue(name, { ...options, ...overrides[name] });
  }
}

export function createQueue(boss: PgBoss): Queue {
  return {
    async send(trx, name, data, options = {}) {
      const singletonKey =
        options.singletonKey ?? (name === QUEUES.orderExpire ? (data as JobPayloads['order.expire']).orderId : undefined);
      await boss.send(name, data, { ...options, singletonKey, db: fromKysely(trx) });
    },
  };
}
