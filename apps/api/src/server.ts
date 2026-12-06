import { buildDeps, createBoss, ensureQueues, loadConfig, type Deps } from '@fena/core';
import type { PgBoss } from 'pg-boss';
import { buildApp } from './app.js';

/** The API only enqueues jobs (boss.start for send); it never calls boss.work. */
async function createDeps(): Promise<Deps & { boss: PgBoss }> {
  const config = loadConfig(process.env);
  const boss = createBoss(config, { role: 'api' });
  const deps = buildDeps(config, boss);
  boss.on('error', (err) => deps.logger.error({ err }, 'pg-boss error'));
  await boss.start();
  await ensureQueues(boss);
  return { ...deps, boss };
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
