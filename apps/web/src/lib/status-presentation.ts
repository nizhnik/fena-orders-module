import type { NotificationStatus, OrderStatus, PaymentStatus, RefundStatus } from '@fena/contracts';

export type Presentation = { label: string; color: string };

export const statusPresentation: {
  order: Record<OrderStatus, Presentation>;
  payment: Record<PaymentStatus, Presentation>;
  refund: Record<RefundStatus, Presentation>;
  notification: Record<NotificationStatus, Presentation>;
} = {
  order: {
    pending: { label: 'Pending', color: 'yellow' },
    confirmed: { label: 'Confirmed', color: 'green' },
    cancelled: { label: 'Cancelled', color: 'gray' },
  },
  payment: {
    awaiting: { label: 'Awaiting payment', color: 'yellow' },
    paid: { label: 'Paid', color: 'green' },
    expired: { label: 'Expired', color: 'gray' },
    cancelled: { label: 'Payment cancelled', color: 'gray' },
    refund_pending: { label: 'Refund pending', color: 'blue' },
    refund_failed: { label: 'Refund failed', color: 'red' },
    refunded: { label: 'Refunded', color: 'violet' },
  },
  refund: {
    pending: { label: 'Refund pending', color: 'blue' },
    succeeded: { label: 'Refunded', color: 'violet' },
    failed: { label: 'Refund failed', color: 'red' },
  },
  notification: {
    queued: { label: 'Email queued', color: 'blue' },
    sent: { label: 'Email sent', color: 'green' },
    failed: { label: 'Email failed', color: 'red' },
  },
};
