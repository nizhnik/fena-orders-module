/*
 * Library verification (pg-boss 12.41.0, read from the installed type definitions):
 * - `send(name, data, options)` accepts `options.db: IDatabase` ({ executeSql(text, values) }), so the
 *   INSERT runs on the caller's connection, i.e. inside the caller's transaction.
 * - `fromKysely(trx)` is exported from the package root and wraps a Kysely transaction as IDatabase,
 *   so we use it instead of a hand-written adapter. It is per-call only (not the constructor `db`).
 * - Queue policies: `standard` does not dedupe on singletonKey; `short` allows one *queued* job per
 *   (name, singletonKey) (unique index on COALESCE(singleton_key,'') for state=created), with
 *   ON CONFLICT DO NOTHING, so a duplicate send is silently dropped.
 * Decision: exactly two queues dedupe, both with policy `short` and a singletonKey that Queue.send
 * defaults to the entity id (a keyless job would collide on the '' key):
 *   - `order.expire`      -> key = orderId        (one pending expiry per order)
 *   - `notification.send` -> key = notificationId (a resend must not duplicate an in-flight send;
 *                            once the job leaves `created` a new one is accepted)
 * `refund.process`, the DLQs and cron queues stay `standard` (singletonKey is ignored there).
 * DLQ handlers write the final `failed` status, so they retry (with backoff) through a short DB outage;
 * pg-boss defaults (2 retries, no delay) could leave a refund `pending` forever.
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

/**
 * The worker runs pg-boss supervision (maintenance, monitoring) and cron scheduling; the API only
 * enqueues jobs, so it turns both off.
 */
export function createBoss(config: Config, options: { role?: 'api' | 'worker' } = {}): PgBoss {
  const supervised = (options.role ?? 'worker') === 'worker';
  return new PgBoss({
    connectionString: config.databaseUrl, schema: 'pgboss', supervise: supervised, schedule: supervised,
  });
}

const RETRIED_WITH_DLQ = {
  retryLimit: 5,
  retryDelay: 5,
  retryBackoff: true,
  retryDelayMax: 300,
  expireInSeconds: 60,
};

const DLQ_RETRY = { retryLimit: 10, retryDelay: 10, retryBackoff: true, retryDelayMax: 300 };

/** Dead-letter queues are created first: a queue's deadLetter must already exist. */
const QUEUE_OPTIONS: ReadonlyArray<readonly [QueueName, Parameters<PgBoss['createQueue']>[1]]> = [
  [QUEUES.notificationSendDlq, DLQ_RETRY],
  [QUEUES.refundProcessDlq, DLQ_RETRY],
  [QUEUES.notificationSend, { ...RETRIED_WITH_DLQ, policy: 'short', deadLetter: QUEUES.notificationSendDlq }],
  [QUEUES.refundProcess, { ...RETRIED_WITH_DLQ, deadLetter: QUEUES.refundProcessDlq }],
  [QUEUES.orderExpire, { policy: 'short', retryLimit: 5, retryBackoff: true }],
  [QUEUES.orderSweepExpired, {}],
  [QUEUES.purgeIdempotencyKeys, {}],
  [QUEUES.reconcile, {}],
];

export async function ensureQueues(boss: PgBoss, overrides: QueueOverrides = {}): Promise<void> {
  for (const [name, options] of QUEUE_OPTIONS) {
    const merged = { ...options, ...overrides[name] };
    if (await boss.getQueue(name)) {
      // Queue policy is immutable; every other option is re-applied so config changes take effect on bootstrap.
      const updatable = { ...merged };
      delete updatable.policy;
      if (Object.keys(updatable).length > 0) await boss.updateQueue(name, updatable);
    } else {
      await boss.createQueue(name, merged);
    }
  }
}

function defaultSingletonKey<N extends keyof JobPayloads>(name: N, data: JobPayloads[N]): string | undefined {
  if (name === QUEUES.orderExpire) return (data as JobPayloads['order.expire']).orderId;
  if (name === QUEUES.notificationSend) return (data as JobPayloads['notification.send']).notificationId;
  return undefined;
}

export function createQueue(boss: PgBoss): Queue {
  return {
    async send(trx, name, data, options = {}) {
      const singletonKey = options.singletonKey ?? defaultSingletonKey(name, data);
      await boss.send(name, data, { ...options, singletonKey, db: fromKysely(trx) });
    },
  };
}
