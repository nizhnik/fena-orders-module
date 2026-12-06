import type { OrderDetailDto } from '@fena/contracts';
import type { Deps } from '../../../shared/deps.js';
import { loadOrderDetail } from '../orders.repository.js';

/** Scoped to the customer: another customer's order is ORDER_NOT_FOUND. */
export async function getOrder(deps: Deps, input: { customerId: string; orderId: string }): Promise<OrderDetailDto> {
  return loadOrderDetail(deps.db, { ...input, now: deps.clock.now() });
}
