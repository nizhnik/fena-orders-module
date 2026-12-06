import type { OrderDetailDto } from '@fena/contracts';

export const ORDER_POLL_MS = 2000;

/** Poll only while async work (payment, refund, email) can still change the order. */
export function orderPollInterval(order: OrderDetailDto | undefined): number | false {
  if (!order) return false;
  const pendingPayment = order.paymentStatus === 'awaiting' || order.paymentStatus === 'refund_pending';
  const queuedEmail = order.notifications.some((notification) => notification.status === 'queued');
  return pendingPayment || queuedEmail ? ORDER_POLL_MS : false;
}
