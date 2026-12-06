import { z } from 'zod';
import {
  Currency, DeliveryCountry, NotificationStatus, NotificationType, OrderAction, OrderEventType,
  OrderStatus, PaymentOutcome, PaymentStatus, RefundStatus,
} from '../enums.js';
import { QuoteLineDto, QuoteRequest } from './quote.js';

export const CreateOrderRequest = QuoteRequest.extend({
  email: z.string().max(254),
  expectedTotalMinor: z.number().int().min(0),
}).strict();
export type CreateOrderRequest = z.infer<typeof CreateOrderRequest>;

export const OrderSummaryDto = z
  .object({
    id: z.string(),
    reference: z.string(),
    createdAt: z.string(),
    currency: Currency,
    totalMinor: z.number().int(),
    orderStatus: OrderStatus,
    paymentStatus: PaymentStatus,
  })
  .strict();
export type OrderSummaryDto = z.infer<typeof OrderSummaryDto>;

export const OrderListQuery = z
  .object({
    cursor: z.string().optional(),
    orderStatus: OrderStatus.optional(),
    paymentStatus: PaymentStatus.optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();
export type OrderListQuery = z.infer<typeof OrderListQuery>;

export const OrderListResponse = z
  .object({ items: z.array(OrderSummaryDto), nextCursor: z.string().nullable() })
  .strict();
export type OrderListResponse = z.infer<typeof OrderListResponse>;

export const PaymentAttemptDto = z
  .object({
    id: z.string(),
    outcome: PaymentOutcome,
    declineReason: z.string().nullable(),
    amountMinor: z.number().int(),
    late: z.boolean(),
    createdAt: z.string(),
  })
  .strict();
export type PaymentAttemptDto = z.infer<typeof PaymentAttemptDto>;

export const RefundDto = z
  .object({
    id: z.string(),
    status: RefundStatus,
    amountMinor: z.number().int(),
    attempts: z.number().int(),
    failureReason: z.string().nullable(),
    requestedAt: z.string(),
    completedAt: z.string().nullable(),
  })
  .strict();
export type RefundDto = z.infer<typeof RefundDto>;

export const NotificationDto = z
  .object({
    id: z.string(),
    type: NotificationType,
    status: NotificationStatus,
    attempts: z.number().int(),
    lastError: z.string().nullable(),
    sentAt: z.string().nullable(),
  })
  .strict();
export type NotificationDto = z.infer<typeof NotificationDto>;

export const OrderEventDto = z
  .object({
    id: z.string(),
    type: OrderEventType,
    data: z.record(z.string(), z.unknown()),
    createdAt: z.string(),
  })
  .strict();
export type OrderEventDto = z.infer<typeof OrderEventDto>;

export const OrderDetailDto = OrderSummaryDto.extend({
  deliveryCountry: DeliveryCountry,
  vatRateBp: z.number().int(),
  couponCode: z.string().nullable(),
  couponBp: z.number().int().nullable(),
  lines: z.array(QuoteLineDto),
  subtotalMinor: z.number().int(),
  discountMinor: z.number().int(),
  netMinor: z.number().int(),
  vatMinor: z.number().int(),
  expiresAt: z.string(),
  paidAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  paymentAttempts: z.array(PaymentAttemptDto),
  refunds: z.array(RefundDto),
  notifications: z.array(NotificationDto),
  events: z.array(OrderEventDto),
  allowedActions: z.array(OrderAction),
}).strict();
export type OrderDetailDto = z.infer<typeof OrderDetailDto>;

export const PaymentAttemptRequest = z.object({ outcome: PaymentOutcome }).strict();
export type PaymentAttemptRequest = z.infer<typeof PaymentAttemptRequest>;
