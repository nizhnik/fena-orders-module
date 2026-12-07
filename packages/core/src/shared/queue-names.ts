export const QUEUES = {
  orderExpire: 'order.expire',
  orderSweepExpired: 'order.sweep-expired',
  notificationSend: 'notification.send',
  notificationSendDlq: 'notification.send.dlq',
  refundProcess: 'refund.process',
  refundProcessDlq: 'refund.process.dlq',
  purgeIdempotencyKeys: 'maintenance.purge-idempotency-keys',
  reconcile: 'maintenance.reconcile',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

interface OrderExpirePayload { orderId: string; requestId?: string }
interface NotificationPayload { notificationId: string; requestId?: string }
interface RefundPayload { refundId: string; requestId?: string }

/** Payloads of the queues that application code enqueues (cron queues carry none). */
export interface JobPayloads {
  'order.expire': OrderExpirePayload;
  'notification.send': NotificationPayload;
  'notification.send.dlq': NotificationPayload;
  'refund.process': RefundPayload;
  'refund.process.dlq': RefundPayload;
}
