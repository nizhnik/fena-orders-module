import { sql } from 'kysely';
import type { Deps } from '@fena/core';

/** Deletes idempotency keys older than 24h and expired sessions; returns the number of keys removed. */
export async function purgeIdempotencyKeys(deps: Deps): Promise<number> {
  const keys = await deps.db.deleteFrom('idempotency_keys')
    .where(sql<boolean>`created_at < now() - interval '24 hours'`).executeTakeFirst();
  await deps.db.deleteFrom('sessions').where(sql<boolean>`expires_at < now()`).execute();
  const removed = Number(keys.numDeletedRows);
  deps.logger.info({ removed }, 'purged idempotency keys');
  return removed;
}

export async function handlePurgeIdempotencyKeys(deps: Deps): Promise<void> {
  await purgeIdempotencyKeys(deps);
}
