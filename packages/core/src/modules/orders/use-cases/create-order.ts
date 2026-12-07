import type { CreateOrderRequest, OrderDetailDto } from '@fena/contracts';
import type { Trx } from '../../../db/database.js';
import type { Deps } from '../../../shared/deps.js';
import { DomainError } from '../../../shared/errors.js';
import { withTransaction } from '../../../shared/transaction.js';
import { redeemCoupon, reserveCoupon } from '../../coupons/redemptions.js';
import { normalizeEmail, type CustomerWithCoupons } from '../../customers/customers.repository.js';
import { recordOrderEvent } from '../../events/record-order-event.js';
import { enqueueNotification } from '../../notifications/use-cases/enqueue-notification.js';
import { reserveStock } from '../../stock/reservations.js';
import { applyTransition } from '../order-transitions.js';
import {
  findOrderByIdempotencyKey, insertPendingOrder, isOrderIdempotencyConflict, loadOrderDetail,
} from '../orders.repository.js';
import { buildQuote } from './quote-order.js';

export interface CreateOrderInput {
  customer: CustomerWithCoupons;
  request: CreateOrderRequest;
  idempotencyKey: string;
  /** Hash of the HTTP request body; a different hash under the same key is IDEMPOTENCY_KEY_REUSED. */
  requestHash?: string;
  requestId?: string;
}

/** A 0-total order (100% coupon) needs no payment: confirm it now, redeem the coupon, queue the email. */
async function settleZeroTotal(trx: Trx, deps: Deps, orderId: string, requestId?: string): Promise<void> {
  const paid = await applyTransition(trx, {
    orderId, transition: 'pay', timeGuard: 'before_expiry',
    event: { type: 'payment_approved', data: { amountMinor: 0, noPaymentRequired: true } },
  });
  if (!paid) throw new Error(`zero-total order ${orderId} could not be confirmed`);
  await redeemCoupon(trx, orderId);
  await enqueueNotification(trx, deps.queue, { orderId, type: 'order_confirmation', requestId });
}

async function createInTransaction(trx: Trx, deps: Deps, input: CreateOrderInput): Promise<string> {
  const { customer, request } = input;
  if (normalizeEmail(request.email) !== normalizeEmail(customer.email)) {
    throw new DomainError('EMAIL_MISMATCH', 'Email does not match the signed-in customer');
  }
  const quote = await buildQuote(trx, deps.config, customer, request);
  if (quote.totalMinor !== request.expectedTotalMinor) {
    throw new DomainError('QUOTE_CHANGED', 'The order total has changed; please review the new quote', {
      expectedTotalMinor: request.expectedTotalMinor, totalMinor: quote.totalMinor,
    });
  }
  const order = await insertPendingOrder(trx, {
    customerId: customer.id, customerEmail: normalizeEmail(customer.email), deliveryCountry: customer.deliveryCountry,
    idempotencyKey: input.idempotencyKey, requestHash: input.requestHash, expiryMinutes: deps.config.orderExpiryMinutes, quote,
  });
  await reserveStock(trx, quote.lines);
  if (quote.couponCode) await reserveCoupon(trx, { customerId: customer.id, code: quote.couponCode, orderId: order.id });
  await recordOrderEvent(trx, order.id, 'order_created', { totalMinor: quote.totalMinor, couponCode: quote.couponCode });
  if (quote.totalMinor === 0) {
    await settleZeroTotal(trx, deps, order.id, input.requestId);
  } else {
    await deps.queue.send(trx, 'order.expire', { orderId: order.id, requestId: input.requestId }, {
      startAfter: order.expiresAt, singletonKey: order.id,
    });
  }
  return order.id;
}

/** The order already created under this key, unless it was created by a different request body. */
async function existingOrderId(deps: Deps, input: CreateOrderInput): Promise<string | null> {
  const existing = await findOrderByIdempotencyKey(deps.db, input.customer.id, input.idempotencyKey);
  if (!existing) return null;
  if (input.requestHash && existing.requestHash && existing.requestHash !== input.requestHash) {
    throw new DomainError('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different request');
  }
  return existing.id;
}

/**
 * Idempotent per (customer, idempotencyKey): a replay returns the existing order. Two concurrent
 * requests with the same key race on the unique constraint; the loser's transaction aborts with
 * 23505 (or, if the winner committed before the loser quoted, with e.g. COUPON_ALREADY_USED) and it
 * returns the winner's order instead — unless the request hashes differ (IDEMPOTENCY_KEY_REUSED).
 * Failures with no order under the key are rethrown.
 */
export async function createOrder(deps: Deps, input: CreateOrderInput): Promise<OrderDetailDto> {
  let orderId = await existingOrderId(deps, input);
  if (!orderId) {
    try {
      orderId = await withTransaction(deps.db, (trx) => createInTransaction(trx, deps, input));
    } catch (error) {
      const winnerId = isOrderIdempotencyConflict(error) || error instanceof DomainError ? await existingOrderId(deps, input) : null;
      if (!winnerId) throw error;
      orderId = winnerId;
    }
  }
  return loadOrderDetail(deps.db, { orderId, customerId: input.customer.id, now: deps.clock.now() });
}
