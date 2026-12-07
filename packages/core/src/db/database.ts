import { Kysely, PostgresDialect, type Transaction } from 'kysely';
import pg from 'pg';
import type { Database } from './types.js';

export type Db = Kysely<Database>;
export type Trx = Transaction<Database>;

type PoolErrorHandler = (error: Error) => void;

const reportToStderr: PoolErrorHandler = (error) => console.error('postgres idle client error', error.message);

/**
 * An idle pooled client can error (server restart, network drop); without a listener node-postgres
 * re-emits it as an uncaught exception. The pool discards that client and reconnects on demand.
 */
export function createPool(databaseUrl: string, onIdleClientError: PoolErrorHandler = reportToStderr): pg.Pool {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 20, statement_timeout: 5000 });
  pool.on('error', onIdleClientError);
  return pool;
}

export function createDb(databaseUrl: string, onIdleClientError?: PoolErrorHandler): Db {
  const pool = createPool(databaseUrl, onIdleClientError);
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}
