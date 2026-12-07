import type {
  NotificationDto, OrderDetailDto, OrderEventDto, OrderEventType, PaymentAttemptDto, QuoteLineDto, RefundDto,
} from '@fena/contracts';
import type { Selectable } from 'kysely';
import type {
  NotificationsTable, OrderEventsTable, OrderLineRow, OrderRow, PaymentAttemptsTable, RefundsTable,
} from '../../db/types.js';
import { safeErrorText } from '../../shared/safe-error-text.js';
import { allowedActions } from './domain/allowed-actions.js';

export interface OrderDetailRows {
  order: OrderRow;
  lines: OrderLineRow[];
  attempts: Selectable<PaymentAttemptsTable>[];
  refunds: Selectable<RefundsTable>[];
  notifications: Selectable<NotificationsTable>[];
  events: Selectable<OrderEventsTable>[];
}

const iso = (d: Date): string => d.toISOString();
const isoOrNull = (d: Date | null): string | null => (d ? d.toISOString() : null);

const toLine = (l: OrderLineRow): QuoteLineDto => ({
  productId: l.product_id, productName: l.product_name, category: l.category,
  unitPriceMinor: l.unit_price_minor, quantity: l.quantity, subtotalMinor: l.subtotal_minor,
  discountMinor: l.discount_minor, netMinor: l.net_minor, vatMinor: l.vat_minor, totalMinor: l.total_minor,
});

const toAttempt = (a: Selectable<PaymentAttemptsTable>): PaymentAttemptDto => ({
  id: a.id, outcome: a.outcome, declineReason: a.decline_reason, amountMinor: a.amount_minor,
  late: a.late, createdAt: iso(a.created_at),
});

const toRefund = (r: Selectable<RefundsTable>): RefundDto => ({
  id: r.id, status: r.status, amountMinor: r.amount_minor, attempts: r.attempts,
  failureReason: r.failure_reason && safeErrorText(r.failure_reason), requestedAt: iso(r.requested_at), completedAt: isoOrNull(r.completed_at),
});

const toNotification = (n: Selectable<NotificationsTable>): NotificationDto => ({
  id: n.id, type: n.type, status: n.status, attempts: n.attempts, lastError: n.last_error && safeErrorText(n.last_error), sentAt: isoOrNull(n.sent_at),
});

/** order_events.id is a bigint → arrives (and stays) a string; `type` is written only via OrderEventType. */
const toEvent = (e: Selectable<OrderEventsTable>): OrderEventDto => ({
  id: e.id, type: e.type as OrderEventType, data: (e.data ?? {}) as Record<string, unknown>, createdAt: iso(e.created_at),
});

export function toOrderDetailDto(rows: OrderDetailRows, now: Date): OrderDetailDto {
  const { order: o } = rows;
  return {
    id: o.id, reference: o.reference, createdAt: iso(o.created_at), currency: o.currency,
    totalMinor: o.total_minor, orderStatus: o.order_status, paymentStatus: o.payment_status,
    deliveryCountry: o.delivery_country, vatRateBp: o.vat_rate_bp, couponCode: o.coupon_code, couponBp: o.coupon_bp,
    lines: rows.lines.map(toLine),
    subtotalMinor: o.subtotal_minor, discountMinor: o.discount_minor, netMinor: o.net_minor, vatMinor: o.vat_minor,
    expiresAt: iso(o.expires_at), paidAt: isoOrNull(o.paid_at), cancelledAt: isoOrNull(o.cancelled_at),
    paymentAttempts: rows.attempts.map(toAttempt),
    refunds: rows.refunds.map(toRefund),
    notifications: rows.notifications.map(toNotification),
    events: rows.events.map(toEvent),
    allowedActions: allowedActions({
      orderStatus: o.order_status, paymentStatus: o.payment_status, expiresAt: o.expires_at, now,
      totalMinor: o.total_minor, notifications: rows.notifications,
    }),
  };
}
