import { sql } from 'kysely';
import type { DeliveryCountry, OrderDetailDto, QuoteDto } from '@fena/contracts';
import type { Db, Trx } from '../../db/database.js';
import type { OrderRow } from '../../db/types.js';
import { DomainError } from '../../shared/errors.js';
import { isUuid } from '../../shared/uuid.js';
import { toOrderDetailDto } from './order-mapper.js';

/** Order row, scoped to the customer when `customerId` is given; null for malformed ids too. */
export async function getOrderRow(db: Db | Trx, orderId: string, customerId?: string): Promise<OrderRow | null> {
  if (!isUuid(orderId)) return null;
  let query = db.selectFrom('orders').selectAll().where('id', '=', orderId);
  if (customerId !== undefined) query = query.where('customer_id', '=', customerId);
  return (await query.executeTakeFirst()) ?? null;
}

/** Customer-scoped order row plus `past_expiry`, compared with DB `now()` (not the app clock). */
export async function getOrderRowWithExpiry(
  db: Db | Trx,
  orderId: string,
  customerId: string,
): Promise<(OrderRow & { past_expiry: boolean }) | null> {
  if (!isUuid(orderId)) return null;
  const row = await db.selectFrom('orders').selectAll()
    .select(sql<boolean>`expires_at <= now()`.as('past_expiry'))
    .where('id', '=', orderId).where('customer_id', '=', customerId)
    .executeTakeFirst();
  return row ?? null;
}

/** Locks the order row until the transaction ends; `past_expiry` compares with DB `now()`. */
export async function lockOrderRow(
  trx: Trx,
  orderId: string,
): Promise<(OrderRow & { past_expiry: boolean }) | null> {
  if (!isUuid(orderId)) return null;
  const row = await trx.selectFrom('orders').selectAll()
    .select(sql<boolean>`expires_at <= now()`.as('past_expiry'))
    .where('id', '=', orderId)
    .forUpdate()
    .executeTakeFirst();
  return row ?? null;
}

export async function loadOrderDetail(
  db: Db | Trx,
  input: { orderId: string; customerId?: string; now: Date },
): Promise<OrderDetailDto> {
  const order = await getOrderRow(db, input.orderId, input.customerId);
  if (!order) throw new DomainError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId });
  const [lines, attempts, refunds, notifications, events] = await Promise.all([
    db.selectFrom('order_lines').selectAll().where('order_id', '=', order.id).orderBy('product_id').execute(),
    db.selectFrom('payment_attempts').selectAll().where('order_id', '=', order.id)
      .orderBy('created_at').orderBy('id').execute(),
    db.selectFrom('refunds').selectAll().where('order_id', '=', order.id)
      .orderBy('requested_at').orderBy('id').execute(),
    db.selectFrom('notifications').selectAll().where('order_id', '=', order.id)
      .orderBy('created_at').orderBy('id').execute(),
    db.selectFrom('order_events').selectAll().where('order_id', '=', order.id).orderBy('id').execute(),
  ]);
  return toOrderDetailDto({ order, lines, attempts, refunds, notifications, events }, input.now);
}

export async function findOrderByIdempotencyKey(
  db: Db | Trx,
  customerId: string,
  idempotencyKey: string,
): Promise<{ id: string; requestHash: string | null } | null> {
  const row = await db.selectFrom('orders').select(['id', 'request_hash'])
    .where('customer_id', '=', customerId).where('idempotency_key', '=', idempotencyKey)
    .executeTakeFirst();
  return row ? { id: row.id, requestHash: row.request_hash } : null;
}

const IDEMPOTENCY_UNIQUE_CONSTRAINT = 'orders_customer_id_idempotency_key_key';

export function isOrderIdempotencyConflict(error: unknown): boolean {
  const e = error as { code?: unknown; constraint?: unknown } | null;
  return e?.code === '23505' && e.constraint === IDEMPOTENCY_UNIQUE_CONSTRAINT;
}

/** Inserts a pending/awaiting order snapshot and its lines; `expires_at` is computed from DB `now()`. */
export async function insertPendingOrder(
  trx: Trx,
  input: { customerId: string; customerEmail: string; deliveryCountry: DeliveryCountry; idempotencyKey: string;
    requestHash?: string; expiryMinutes: number; quote: QuoteDto },
): Promise<{ id: string; expiresAt: Date }> {
  const { quote } = input;
  const order = await trx.insertInto('orders').values({
    customer_id: input.customerId, customer_email: input.customerEmail, delivery_country: input.deliveryCountry,
    currency: quote.currency, vat_rate_bp: quote.vatRateBp, coupon_code: quote.couponCode, coupon_bp: quote.couponBp,
    subtotal_minor: quote.subtotalMinor, discount_minor: quote.discountMinor, net_minor: quote.netMinor,
    vat_minor: quote.vatMinor, total_minor: quote.totalMinor,
    order_status: 'pending', payment_status: 'awaiting', idempotency_key: input.idempotencyKey,
    request_hash: input.requestHash ?? null,
    expires_at: sql<Date>`now() + make_interval(mins => ${input.expiryMinutes})`,
  }).returning(['id', 'expires_at']).executeTakeFirstOrThrow();
  await trx.insertInto('order_lines').values(quote.lines.map((l) => ({
    order_id: order.id, product_id: l.productId, product_name: l.productName, category: l.category,
    unit_price_minor: l.unitPriceMinor, quantity: l.quantity, subtotal_minor: l.subtotalMinor,
    discount_minor: l.discountMinor, net_minor: l.netMinor, vat_minor: l.vatMinor, total_minor: l.totalMinor,
  }))).execute();
  return { id: order.id, expiresAt: order.expires_at };
}

/** Dev tooling: moves an awaiting order's expiry to DB `now()`; other orders are left as they are. */
export async function setExpiresAtNowIfAwaiting(db: Db | Trx, orderId: string): Promise<void> {
  await db.updateTable('orders').set({ expires_at: sql`now()`, updated_at: sql`now()` })
    .where('id', '=', orderId).where('payment_status', '=', 'awaiting')
    .execute();
}
