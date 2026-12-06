import type { NotificationType, OrderEventType } from '@fena/contracts';

/** Order event type -> human label for the timeline. One place, typed over the contracts enum. */
export const eventLabels: Record<OrderEventType, string> = {
  order_created: 'Order placed',
  payment_declined: 'Payment declined',
  payment_approved: 'Payment approved',
  payment_approved_late: 'Payment approved after expiry',
  order_expired: 'Order expired',
  order_cancelled: 'Order cancelled',
  refund_requested: 'Refund requested',
  refund_succeeded: 'Refund completed',
  refund_failed: 'Refund failed',
  notification_queued: 'Email queued',
  notification_sent: 'Email sent',
  notification_failed: 'Email failed',
  notification_resent: 'Email resend requested',
};

export const notificationTypeLabels: Record<NotificationType, string> = {
  order_confirmation: 'Order confirmation',
  refund_confirmation: 'Refund confirmation',
};
