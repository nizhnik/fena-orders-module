import { sql } from 'kysely';
import type { Deps } from '../../../shared/deps.js';
import { DomainError } from '../../../shared/errors.js';
import { withTransaction } from '../../../shared/transaction.js';
import { findCustomerById } from '../../customers/customers.repository.js';
import { recordOrderEvent } from '../../events/record-order-event.js';
import { loadOrderDetail } from '../../orders/orders.repository.js';
import { renderOrderEmail } from '../templates/order-email.js';

const MAX_ERROR_LENGTH = 500;

/** Claims an attempt in a short transaction; null when the notification is already sent. */
async function claimAttempt(deps: Deps, notificationId: string) {
  return withTransaction(deps.db, async (trx) => {
    const n = await trx.selectFrom('notifications').selectAll()
      .where('id', '=', notificationId).forUpdate().executeTakeFirst();
    if (!n) throw new DomainError('NOTIFICATION_NOT_FOUND', 'Notification not found', { notificationId });
    if (n.status === 'sent') return null;
    await trx.updateTable('notifications').set((eb) => ({ attempts: eb('attempts', '+', 1), updated_at: sql`now()` }))
      .where('id', '=', n.id).execute();
    return n;
  });
}

async function deliver(deps: Deps, n: { id: string; order_id: string; type: 'order_confirmation' | 'refund_confirmation' }) {
  const order = await deps.db.selectFrom('orders').select(['customer_id', 'customer_email'])
    .where('id', '=', n.order_id).executeTakeFirstOrThrow();
  const [detail, customer] = await Promise.all([
    loadOrderDetail(deps.db, { orderId: n.order_id, now: deps.clock.now() }),
    findCustomerById(deps.db, order.customer_id),
  ]);
  const mail = renderOrderEmail(detail, n.type, customer?.name ?? 'customer');
  // No DB transaction is open here: never hold one across network I/O.
  await deps.mailer.send({ to: order.customer_email, ...mail, messageId: `<${n.id}@orders.local>` });
}

export async function sendNotification(deps: Deps, input: { notificationId: string }): Promise<'sent' | 'skipped'> {
  const n = await claimAttempt(deps, input.notificationId);
  if (!n) return 'skipped';
  try {
    await deliver(deps, n);
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR_LENGTH);
    await deps.db.updateTable('notifications').set({ last_error: message }).where('id', '=', n.id).execute();
    throw error;
  }
  await withTransaction(deps.db, async (trx) => {
    await trx.updateTable('notifications')
      .set({ status: 'sent', sent_at: deps.clock.now(), last_error: null })
      .where('id', '=', n.id).execute();
    await recordOrderEvent(trx, n.order_id, 'notification_sent', { notificationId: n.id, type: n.type });
  });
  return 'sent';
}
