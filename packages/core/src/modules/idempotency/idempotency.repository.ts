import type { Db, Trx } from '../../db/database.js';

/** A stored HTTP response for (scope, key); scope binds the key to one customer and one endpoint. */
export interface IdempotencyRecord {
  requestHash: string;
  responseStatus: number | null;
  responseBody: unknown;
}

export async function findIdempotencyRecord(db: Db | Trx, scope: string, key: string): Promise<IdempotencyRecord | null> {
  const row = await db.selectFrom('idempotency_keys')
    .select(['request_hash', 'response_status', 'response_body'])
    .where('scope', '=', scope).where('key', '=', key)
    .executeTakeFirst();
  if (!row) return null;
  return { requestHash: row.request_hash, responseStatus: row.response_status, responseBody: row.response_body };
}

/** First write wins: a concurrent duplicate that also succeeded does not overwrite the stored response. */
export async function saveIdempotencyRecord(
  db: Db | Trx,
  input: { scope: string; key: string } & IdempotencyRecord,
): Promise<void> {
  await db.insertInto('idempotency_keys').values({
    scope: input.scope,
    key: input.key,
    request_hash: input.requestHash,
    response_status: input.responseStatus,
    response_body: JSON.stringify(input.responseBody),
  }).onConflict((oc) => oc.columns(['scope', 'key']).doNothing()).execute();
}
