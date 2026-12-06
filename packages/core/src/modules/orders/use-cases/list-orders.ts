import { sql } from 'kysely';
import { z } from 'zod';
import type { OrderListQuery, OrderListResponse, OrderSummaryDto } from '@fena/contracts';
import type { Deps } from '../../../shared/deps.js';
import { DomainError } from '../../../shared/errors.js';

/** Keyset position; `createdAt` keeps Postgres microseconds so rows within one millisecond are not skipped. */
const Cursor = z.object({ createdAt: z.iso.datetime(), id: z.uuid() }).strict();
type Cursor = z.infer<typeof Cursor>;

const encodeCursor = (cursor: Cursor): string => Buffer.from(JSON.stringify(cursor)).toString('base64url');

function decodeCursor(raw: string): Cursor {
  try {
    return Cursor.parse(JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')));
  } catch {
    throw new DomainError('VALIDATION_FAILED', 'Invalid cursor', { field: 'cursor' });
  }
}

/** Caller's orders, newest first, keyset-paginated on (created_at, id) — served by the listing index. */
export async function listOrders(
  deps: Deps,
  input: { customerId: string; query: OrderListQuery },
): Promise<OrderListResponse> {
  const { query } = input;
  const cursor = query.cursor === undefined ? null : decodeCursor(query.cursor);
  let select = deps.db.selectFrom('orders')
    .select(['id', 'reference', 'created_at', 'currency', 'total_minor', 'order_status', 'payment_status'])
    .select(sql<string>`to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as('cursor_at'))
    .where('customer_id', '=', input.customerId);
  if (query.orderStatus) select = select.where('order_status', '=', query.orderStatus);
  if (query.paymentStatus) select = select.where('payment_status', '=', query.paymentStatus);
  if (cursor) {
    select = select.where(sql<boolean>`(created_at, id) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`);
  }
  const rows = await select.orderBy('created_at', 'desc').orderBy('id', 'desc').limit(query.limit + 1).execute();
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  const items: OrderSummaryDto[] = page.map((o) => ({
    id: o.id, reference: o.reference, createdAt: o.created_at.toISOString(), currency: o.currency,
    totalMinor: o.total_minor, orderStatus: o.order_status, paymentStatus: o.payment_status,
  }));
  return {
    items,
    nextCursor: rows.length > query.limit && last ? encodeCursor({ createdAt: last.cursor_at, id: last.id }) : null,
  };
}
