import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'kysely';
import { createDb, type Db } from '../src/db/database.js';
import { migrateToLatest } from '../src/db/migrate.js';

export interface TestDb {
  db: Db;
  url: string;
  stop(): Promise<void>;
}

/** One migrated Postgres container per test file: call in beforeAll, `stop()` in afterAll. */
export async function startTestDb(): Promise<TestDb> {
  const container = await new PostgreSqlContainer('postgres:17-alpine').start();
  const url = container.getConnectionUri();
  const db = createDb(url);
  await migrateToLatest(db);
  return {
    db,
    url,
    async stop() {
      await db.destroy();
      await container.stop();
    },
  };
}

/** Empties every app table and restarts identities/sequences; dev_settings goes back to (0, 0). */
export async function resetDb(db: Db): Promise<void> {
  const { rows } = await sql<{ table_name: string }>`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      AND table_name NOT LIKE 'kysely_%' AND table_name <> 'dev_settings'`.execute(db);
  const tables = rows.map((r) => `"${r.table_name}"`).join(', ');
  await sql.raw(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`).execute(db);
  await sql`UPDATE dev_settings SET email_failure_rate = 0, refund_failure_rate = 0`.execute(db);
}
