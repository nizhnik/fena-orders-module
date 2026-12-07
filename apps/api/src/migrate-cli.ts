import { pathToFileURL } from 'node:url';
import { createDb, createLogger, loadConfig, migrateToLatest, seed, type Db } from '@fena/core';

/** Schema to latest, then the demo fixtures. Both steps are idempotent, so this runs on every `compose up`. */
export async function migrateAndSeed(db: Db): Promise<void> {
  await migrateToLatest(db);
  await seed(db);
}

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const logger = createLogger(config);
  const db = createDb(config.databaseUrl, (error) => logger.error({ err: error }, 'postgres idle client error'));
  try {
    await migrateAndSeed(db);
    logger.info('database migrated and seeded');
  } finally {
    await db.destroy();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
