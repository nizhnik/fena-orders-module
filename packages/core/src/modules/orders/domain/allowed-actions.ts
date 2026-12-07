import type { NotificationStatus, OrderAction, OrderStatus, PaymentStatus } from '@fena/contracts';
import { isRefundable } from './refundable.js';

export function allowedActions(input: {
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  expiresAt: Date;
  now: Date;
  totalMinor: number;
  notifications: { status: NotificationStatus }[];
}): OrderAction[] {
  const actions: OrderAction[] = [];
  const { orderStatus, paymentStatus } = input;
  if (orderStatus === 'pending' && paymentStatus === 'awaiting') {
    if (input.now.getTime() < input.expiresAt.getTime()) {
      actions.push('approve_payment', 'decline_payment', 'cancel');
    }
  } else if (paymentStatus === 'paid') {
    if (isRefundable({ paymentStatus, totalMinor: input.totalMinor })) actions.push('request_refund');
  } else if (paymentStatus === 'refund_failed') {
    actions.push('retry_refund');
  } else if (paymentStatus === 'expired' || paymentStatus === 'cancelled') {
    actions.push('reorder');
  }
  if (input.notifications.some((n) => n.status === 'failed')) actions.push('resend_notification');
  return actions;
}
