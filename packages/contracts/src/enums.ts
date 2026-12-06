import { z } from 'zod';

export const OrderStatus = z.enum(['pending', 'confirmed', 'cancelled']);
export type OrderStatus = z.infer<typeof OrderStatus>;

export const PaymentStatus = z.enum([
  'awaiting', 'paid', 'expired', 'cancelled', 'refund_pending', 'refund_failed', 'refunded',
]);
export type PaymentStatus = z.infer<typeof PaymentStatus>;

export const PaymentOutcome = z.enum(['approved', 'declined']);
export type PaymentOutcome = z.infer<typeof PaymentOutcome>;

export const RefundStatus = z.enum(['pending', 'succeeded', 'failed']);
export type RefundStatus = z.infer<typeof RefundStatus>;

export const NotificationStatus = z.enum(['queued', 'sent', 'failed']);
export type NotificationStatus = z.infer<typeof NotificationStatus>;

export const NotificationType = z.enum(['order_confirmation', 'refund_confirmation']);
export type NotificationType = z.infer<typeof NotificationType>;

export const CouponRedemptionStatus = z.enum(['reserved', 'redeemed', 'released']);
export type CouponRedemptionStatus = z.infer<typeof CouponRedemptionStatus>;

export const Currency = z.enum(['GBP', 'EUR']);
export type Currency = z.infer<typeof Currency>;

export const DeliveryCountry = z.enum(['GB', 'IE']);
export type DeliveryCountry = z.infer<typeof DeliveryCountry>;

export const Category = z.enum(['furniture', 'electronics']);
export type Category = z.infer<typeof Category>;

export const OrderAction = z.enum([
  'approve_payment', 'decline_payment', 'cancel', 'request_refund', 'retry_refund',
  'resend_notification', 'reorder',
]);
export type OrderAction = z.infer<typeof OrderAction>;

export const Availability = z.enum(['in_stock', 'backorder', 'out_of_stock', 'not_priced']);
export type Availability = z.infer<typeof Availability>;

export const OrderEventType = z.enum([
  'order_created', 'payment_declined', 'payment_approved', 'payment_approved_late', 'order_expired',
  'order_cancelled', 'refund_requested', 'refund_succeeded', 'refund_failed', 'notification_queued',
  'notification_sent', 'notification_failed', 'notification_resent',
]);
export type OrderEventType = z.infer<typeof OrderEventType>;
