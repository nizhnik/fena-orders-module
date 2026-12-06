import { Migrator, type Migration } from 'kysely/migration';
import type { Db } from './database.js';
import * as init from './migrations/0001_init.js';

const migrations: Record<string, Migration> = { '0001_init': init };

export async function migrateToLatest(db: Db): Promise<void> {
  const migrator = new Migrator({ db, provider: { getMigrations: async () => migrations } });
  const { error } = await migrator.migrateToLatest();
  if (error) throw error instanceof Error ? error : new Error(String(error));
}
