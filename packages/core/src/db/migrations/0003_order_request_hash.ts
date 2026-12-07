import { sql, type Kysely } from 'kysely';

/**
 * Hash of the `POST /orders` request that created the order (from the HTTP idempotency plugin). Lets
 * createOrder refuse a concurrent request that reuses the Idempotency-Key with a different body.
 * Nullable: orders created before this migration (or without a hash) are not compared.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE orders ADD COLUMN request_hash text`.execute(db);
}
