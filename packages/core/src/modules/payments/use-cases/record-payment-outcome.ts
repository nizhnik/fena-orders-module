import type { PaymentOutcome } from '@fena/contracts';
import type { Trx } from '../../../db/database.js';
import type { OrderRow } from '../../../db/types.js';
import type { Deps } from '../../../shared/deps.js';
import { DomainError } from '../../../shared/errors.js';
import { withTransaction } from '../../../shared/transaction.js';
import { redeemCoupon } from '../../coupons/redemptions.js';
import { recordOrderEvent } from '../../events/record-order-event.js';
import { enqueueNotification } from '../../notifications/use-cases/enqueue-notification.js';
import { applyTransition } from '../../orders/order-transitions.js';
import { lockOrderRow } from '../../orders/orders.repository.js';
import { expireOrderInTx } from '../../orders/use-cases/expire-order.js';
import { createRefundInTx } from '../../refunds/create-refund.js';
import { hasAttemptWithKey } from '../payment-attempts.repository.js';

export interface PaymentOutcomeInput {
  orderId: string;
  outcome: PaymentOutcome;
  providerReference: string;
  declineReason: string | null;
  idempotencyKey: string;
  requestId?: string;
}

type LockedOrder = OrderRow & { past_expiry: boolean };

const ATTEMPT_UNIQUE_CONSTRAINT = 'payment_attempts_order_id_idempotency_key_key';

function isAttemptReplay(error: unknown): boolean {
  const e = error as { code?: unknown; constraint?: unknown } | null;
  return e?.code === '23505' && e.constraint === ATTEMPT_UNIQUE_CONSTRAINT;
}

const invalid = (order: OrderRow) =>
  new DomainError('INVALID_TRANSITION', 'Payment cannot be recorded for this order in its current state', {
    orderId: order.id, orderStatus: order.order_status, paymentStatus: order.payment_status,
  });

async function insertAttempt(trx: Trx, order: OrderRow, input: PaymentOutcomeInput, late = false): Promise<void> {
  await trx.insertInto('payment_attempts').values({
    order_id: order.id, outcome: input.outcome, decline_reason: input.declineReason, amount_minor: order.total_minor,
    late, provider_reference: input.providerReference, idempotency_key: input.idempotencyKey,
  }).execute();
}

/** A decline only counts while the order is still payable; the payment stays `awaiting` (retryable). */
async function recordDecline(trx: Trx, order: LockedOrder, input: PaymentOutcomeInput): Promise<void> {
  if (order.payment_status !== 'awaiting' || order.past_expiry) throw invalid(order);
  await insertAttempt(trx, order, input);
  await recordOrderEvent(trx, order.id, 'payment_declined', { declineReason: input.declineReason });
}

/** Money arrived after expiry/cancellation: record it and refund it automatically (it can't be revoked). */
async function recordLateApproval(trx: Trx, deps: Deps, order: OrderRow, input: PaymentOutcomeInput): Promise<void> {
  const amountMinor = order.total_minor;
  await insertAttempt(trx, order, input, true);
  await recordOrderEvent(trx, order.id, 'payment_approved_late', { amountMinor });
  const moved = await applyTransition(trx, {
    orderId: order.id, transition: 'late_payment_refund',
    event: { type: 'refund_requested', data: { automatic: true, amountMinor } },
  });
  if (!moved) throw invalid(order);
  await createRefundInTx(trx, deps.queue, { orderId: order.id, amountMinor, requestId: input.requestId });
}

async function recordApproval(trx: Trx, deps: Deps, order: LockedOrder, input: PaymentOutcomeInput): Promise<void> {
  const paid = await applyTransition(trx, {
    orderId: order.id, transition: 'pay', timeGuard: 'before_expiry',
    event: { type: 'payment_approved', data: { amountMinor: order.total_minor } },
  });
  if (paid) {
    await insertAttempt(trx, order, input);
    await redeemCoupon(trx, order.id);
    await enqueueNotification(trx, deps.queue, {
      orderId: order.id, type: 'order_confirmation', requestId: input.requestId,
    });
    return;
  }
  // Stale tab: still awaiting but past expires_at (expiry job not run yet) → expire first, then late path.
  const expiredNow = order.payment_status === 'awaiting' && (await expireOrderInTx(trx, order.id));
  if (expiredNow || order.payment_status === 'expired' || order.payment_status === 'cancelled') {
    return recordLateApproval(trx, deps, order, input);
  }
  throw invalid(order);
}

async function recordInTx(trx: Trx, deps: Deps, input: PaymentOutcomeInput): Promise<void> {
  // Row lock serialises outcomes for one order, so a replayed key is seen below rather than misread as a conflict.
  const order = await lockOrderRow(trx, input.orderId);
  if (!order) throw new DomainError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId });
  if (await hasAttemptWithKey(trx, order.id, input.idempotencyKey)) return;
  if (input.outcome === 'declined') return recordDecline(trx, order, input);
  return recordApproval(trx, deps, order, input);
}

/**
 * The single entry point for a provider result (sync simulation today, webhook in production).
 * Idempotent per (order, idempotencyKey). One transaction: attempt + transition + events + jobs.
 */
export async function recordPaymentOutcome(deps: Deps, input: PaymentOutcomeInput): Promise<void> {
  try {
    await withTransaction(deps.db, (trx) => recordInTx(trx, deps, input));
  } catch (error) {
    // A 23505 aborts the transaction, so it is caught out here: the same outcome was already recorded.
    if (!isAttemptReplay(error)) throw error;
  }
}
