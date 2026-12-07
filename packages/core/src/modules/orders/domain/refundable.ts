import type { PaymentStatus } from '@fena/contracts';

/**
 * A refund can be requested for a paid order that actually took money: a £0 order (100% coupon) has
 * nothing to return. A failed refund is retried (`retry_refund`), not requested again.
 */
export function isRefundable(order: { paymentStatus: PaymentStatus; totalMinor: number }): boolean {
  return order.paymentStatus === 'paid' && order.totalMinor > 0;
}
