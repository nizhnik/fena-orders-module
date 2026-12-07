import { Migrator, type Migration } from 'kysely/migration';
import type { Db } from './database.js';
import * as init from './migrations/0001_init.js';
import * as activityTimestamps from './migrations/0002_activity_timestamps.js';
import * as orderRequestHash from './migrations/0003_order_request_hash.js';

const migrations: Record<string, Migration> = {
  '0001_init': init,
  '0002_activity_timestamps': activityTimestamps,
  '0003_order_request_hash': orderRequestHash,
};

export async function migrateToLatest(db: Db): Promise<void> {
  const migrator = new Migrator({ db, provider: { getMigrations: async () => migrations } });
  const { error } = await migrator.migrateToLatest();
  if (error) throw error instanceof Error ? error : new Error(String(error));
}
