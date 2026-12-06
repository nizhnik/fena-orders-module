import type { Db, Trx } from '../db/database.js';

const RETRYABLE_CODES = new Set(['40P01', '40001']); // deadlock_detected, serialization_failure

function isRetryable(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && RETRYABLE_CODES.has(code);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Runs `fn` in a transaction; retries (new transaction) on deadlock / serialization failure. */
export async function withTransaction<T>(
  db: Db,
  fn: (trx: Trx) => Promise<T>,
  opts: { retries?: number } = {},
): Promise<T> {
  const retries = opts.retries ?? 3;
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.transaction().execute(fn);
    } catch (error) {
      if (!isRetryable(error) || attempt >= retries) throw error;
      await sleep(Math.random() * 20 * (attempt + 1));
    }
  }
}
