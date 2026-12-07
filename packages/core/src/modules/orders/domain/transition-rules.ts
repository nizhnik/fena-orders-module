import type { OrderStatus, PaymentStatus } from '@fena/contracts';

export type TransitionName =
  | 'pay' | 'expire' | 'cancel' | 'request_refund' | 'retry_refund'
  | 'late_payment_refund' | 'refund_succeeded' | 'refund_failed';

export interface StatusPair {
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
}

const pair = (orderStatus: OrderStatus, paymentStatus: PaymentStatus): StatusPair => ({
  orderStatus,
  paymentStatus,
});

const PENDING_AWAITING = pair('pending', 'awaiting');
const REFUND_PENDING_FROM = [pair('confirmed', 'refund_pending'), pair('cancelled', 'refund_pending')];
const REFUND_FAILED_FROM = [pair('confirmed', 'refund_failed'), pair('cancelled', 'refund_failed')];

export const TRANSITIONS: Record<
  TransitionName,
  { from: StatusPair[]; to: { orderStatus?: OrderStatus; paymentStatus: PaymentStatus } }
> = {
  pay: { from: [PENDING_AWAITING], to: { orderStatus: 'confirmed', paymentStatus: 'paid' } },
  expire: { from: [PENDING_AWAITING], to: { orderStatus: 'cancelled', paymentStatus: 'expired' } },
  cancel: { from: [PENDING_AWAITING], to: { orderStatus: 'cancelled', paymentStatus: 'cancelled' } },
  request_refund: { from: [pair('confirmed', 'paid')], to: { paymentStatus: 'refund_pending' } },
  /** Re-opens the failed refund (same refund id, so the provider dedupes it). */
  retry_refund: { from: REFUND_FAILED_FROM, to: { paymentStatus: 'refund_pending' } },
  late_payment_refund: {
    from: [pair('cancelled', 'expired'), pair('cancelled', 'cancelled')],
    to: { paymentStatus: 'refund_pending' },
  },
  /** From refund_failed too: the provider's success can arrive after the DLQ gave up (late success). */
  refund_succeeded: {
    from: [...REFUND_PENDING_FROM, ...REFUND_FAILED_FROM],
    to: { orderStatus: 'cancelled', paymentStatus: 'refunded' },
  },
  refund_failed: { from: REFUND_PENDING_FROM, to: { paymentStatus: 'refund_failed' } },
};

/** Mirrors the CHECK constraint on orders (order_status, payment_status). */
export const ALLOWED_STATUS_PAIRS: StatusPair[] = [
  pair('pending', 'awaiting'),
  pair('confirmed', 'paid'),
  pair('confirmed', 'refund_pending'),
  pair('confirmed', 'refund_failed'),
  pair('cancelled', 'expired'),
  pair('cancelled', 'cancelled'),
  pair('cancelled', 'refund_pending'),
  pair('cancelled', 'refund_failed'),
  pair('cancelled', 'refunded'),
];

export function nextPair(from: StatusPair, t: TransitionName): StatusPair | null {
  const rule = TRANSITIONS[t];
  const allowed = rule.from.some(
    (f) => f.orderStatus === from.orderStatus && f.paymentStatus === from.paymentStatus,
  );
  if (!allowed) return null;
  return {
    orderStatus: rule.to.orderStatus ?? from.orderStatus,
    paymentStatus: rule.to.paymentStatus,
  };
}
