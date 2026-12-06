import { randomUUID } from 'node:crypto';
import type { OrderDetailDto } from '@fena/contracts';
import type { Deps } from '../../../shared/deps.js';
import { DomainError } from '../../../shared/errors.js';
import { getOrderRow, loadOrderDetail, setExpiresAtNowIfAwaiting } from '../../orders/orders.repository.js';
import { recordPaymentOutcome } from '../../payments/use-cases/record-payment-outcome.js';

/**
 * Dev panel "Simulate late approval": the provider's approval arrives after the countdown hit zero
 * (the UI hides Approve then). Each call is a new provider delivery, hence a generated idempotency key.
 */
export async function simulateLateApproval(deps: Deps, input: { orderId: string }): Promise<OrderDetailDto> {
  const order = await getOrderRow(deps.db, input.orderId);
  if (!order) throw new DomainError('ORDER_NOT_FOUND', 'Order not found', { orderId: input.orderId });
  await setExpiresAtNowIfAwaiting(deps.db, order.id);
  await recordPaymentOutcome(deps, {
    orderId: order.id, outcome: 'approved', providerReference: `sim_late_${randomUUID()}`,
    declineReason: null, idempotencyKey: `dev-late-${randomUUID()}`,
  });
  return loadOrderDetail(deps.db, { orderId: order.id, now: deps.clock.now() });
}
