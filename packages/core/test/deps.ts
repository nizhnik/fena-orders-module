import type { PgBoss } from 'pg-boss';
import { pino } from 'pino';
import type { Db } from '../src/db/database.js';
import { systemClock } from '../src/shared/clock.js';
import type { Config } from '../src/shared/config.js';
import type { Deps } from '../src/shared/deps.js';
import { createBoss, createQueue, ensureQueues, type QueueOverrides } from '../src/shared/queue.js';

export const testConfig = (url: string): Config => ({
  nodeEnv: 'test',
  port: 3000,
  databaseUrl: url,
  webOrigin: 'http://localhost:5173',
  orderExpiryMinutes: 10,
  vatRatesBp: { GB: 2000, IE: 2300 },
  smtp: { host: 'localhost', port: 1025, from: 'orders@fena-shop.local' },
  devToolsEnabled: false,
  logLevel: 'silent',
  providerTimeoutMs: 20_000,
});

/**
 * Real pg-boss (started, schema `pgboss`) + real Queue against the test container; stub mailer and
 * providers; silent logger. Clock defaults to systemClock because pg-boss and DB `now()` are real
 * time; pass `overrides.clock` (e.g. fixedClock) when a test needs determinism.
 * Callers must `await boss.stop()` in afterAll.
 */
export async function createTestDeps(
  db: Db,
  url: string,
  overrides: Partial<Deps> = {},
  queueOverrides: QueueOverrides = {},
): Promise<Deps & { boss: PgBoss }> {
  const config = testConfig(url);
  const boss = createBoss(config);
  await boss.start();
  await ensureQueues(boss, queueOverrides);
  return {
    db,
    clock: systemClock,
    queue: createQueue(boss),
    mailer: { send: async () => undefined },
    paymentProvider: {
      authorise: async ({ outcome }) => ({
        outcome,
        providerReference: 'test-pay-ref',
        declineReason: outcome === 'declined' ? 'declined' : null,
      }),
    },
    refundProvider: { refund: async () => ({ providerReference: 'test-refund-ref' }) },
    logger: pino({ level: 'silent' }),
    config,
    ...overrides,
    boss,
  };
}
