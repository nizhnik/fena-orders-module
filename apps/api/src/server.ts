import {
  createBoss, createDb, createLogger, createQueue, createSimulatedPaymentProvider, createSimulatedRefundProvider,
  createSmtpMailer, ensureQueues, getDevSettings, loadConfig, systemClock, withFailureInjection, type Deps,
  type DevSettings,
} from '@fena/core';
import type { PgBoss } from 'pg-boss';
import { buildApp } from './app.js';

/** Real adapters. The API only enqueues jobs (boss.start for send); it never calls boss.work. */
async function createDeps(): Promise<Deps & { boss: PgBoss }> {
  const config = loadConfig(process.env);
  const logger = createLogger(config);
  const db = createDb(config.databaseUrl);
  const boss = createBoss(config);
  boss.on('error', (err) => logger.error({ err }, 'pg-boss error'));
  await boss.start();
  await ensureQueues(boss);
  const devRate = (key: keyof DevSettings) => async () => (await getDevSettings(db))[key];
  return {
    db, clock: systemClock, queue: createQueue(boss), logger, config, boss,
    mailer: withFailureInjection(createSmtpMailer(config), devRate('emailFailureRate')),
    paymentProvider: createSimulatedPaymentProvider(),
    refundProvider: createSimulatedRefundProvider(devRate('refundFailureRate')),
  };
}

async function main(): Promise<void> {
  const deps = await createDeps();
  const app = await buildApp(deps);
  await app.listen({ port: deps.config.port, host: '0.0.0.0' });

  const shutdown = async (signal: string) => {
    deps.logger.info({ signal }, 'shutting down');
    app.readiness.ready = false; // readiness flips first (spec §9.9)
    await app.close(); // drains in-flight requests
    await deps.boss.stop({ graceful: true });
    await deps.db.destroy();
  };
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      shutdown(signal).then(
        () => process.exit(0),
        (err: unknown) => {
          deps.logger.error({ err }, 'shutdown failed');
          process.exit(1);
        },
      );
    });
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
