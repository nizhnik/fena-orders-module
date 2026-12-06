import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import type { Db } from '../../db/database.js';

export const SESSION_TTL_HOURS = 24;

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Stores only the token hash; expiry is computed with DB `now()`. */
export async function insertSession(db: Db, input: { tokenHash: string; customerId: string }): Promise<void> {
  await db.insertInto('sessions').values({
    token_hash: input.tokenHash,
    customer_id: input.customerId,
    expires_at: sql<Date>`now() + make_interval(hours => ${SESSION_TTL_HOURS})`,
  }).execute();
}

/** Returns the customer id for an unexpired session (DB `now()`), else null. */
export async function findActiveSessionCustomerId(db: Db, tokenHash: string): Promise<string | null> {
  const row = await db.selectFrom('sessions').select('customer_id')
    .where('token_hash', '=', tokenHash).where('expires_at', '>', sql<Date>`now()`).executeTakeFirst();
  return row?.customer_id ?? null;
}
