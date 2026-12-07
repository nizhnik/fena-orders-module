import { describe, expect, it } from 'vitest';
import type { OrderStatus, PaymentStatus } from '@fena/contracts';
import { ALLOWED_STATUS_PAIRS, TRANSITIONS, nextPair, type TransitionName } from './transition-rules.js';

const names = Object.keys(TRANSITIONS) as TransitionName[];

describe('transition rules', () => {
  it('has the 9 allowed pairs', () => expect(ALLOWED_STATUS_PAIRS).toHaveLength(9));

  it('is closed: results are null or an allowed pair', () => {
    for (const t of names) {
      for (const from of ALLOWED_STATUS_PAIRS) {
        const next = nextPair(from, t);
        if (next !== null) expect(ALLOWED_STATUS_PAIRS).toContainEqual(next);
      }
    }
  });

  it('every declared from-pair is an allowed pair', () => {
    for (const t of names) for (const f of TRANSITIONS[t].from) expect(ALLOWED_STATUS_PAIRS).toContainEqual(f);
  });

  it('rejects request_refund on pending/awaiting', () => {
    expect(nextPair({ orderStatus: 'pending', paymentStatus: 'awaiting' }, 'request_refund')).toBeNull();
  });

  it('late payment refund keeps order cancelled', () => {
    expect(nextPair({ orderStatus: 'cancelled', paymentStatus: 'expired' }, 'late_payment_refund'))
      .toEqual({ orderStatus: 'cancelled', paymentStatus: 'refund_pending' });
  });

  it('late payment refund also applies to a customer-cancelled order', () => {
    expect(nextPair({ orderStatus: 'cancelled', paymentStatus: 'cancelled' }, 'late_payment_refund'))
      .toEqual({ orderStatus: 'cancelled', paymentStatus: 'refund_pending' });
  });

  it('refund_succeeded cancels a confirmed order', () => {
    expect(nextPair({ orderStatus: 'confirmed', paymentStatus: 'refund_pending' }, 'refund_succeeded'))
      .toEqual({ orderStatus: 'cancelled', paymentStatus: 'refunded' });
  });

  it('request_refund leaves order status unchanged', () => {
    expect(nextPair({ orderStatus: 'confirmed', paymentStatus: 'paid' }, 'request_refund'))
      .toEqual({ orderStatus: 'confirmed', paymentStatus: 'refund_pending' });
  });

  it('a failed refund is retried with retry_refund, not request_refund', () => {
    expect(nextPair({ orderStatus: 'confirmed', paymentStatus: 'refund_failed' }, 'request_refund')).toBeNull();
    expect(nextPair({ orderStatus: 'confirmed', paymentStatus: 'refund_failed' }, 'retry_refund'))
      .toEqual({ orderStatus: 'confirmed', paymentStatus: 'refund_pending' });
  });

  it('a late refund success moves refund_failed to refunded', () => {
    expect(nextPair({ orderStatus: 'confirmed', paymentStatus: 'refund_failed' }, 'refund_succeeded'))
      .toEqual({ orderStatus: 'cancelled', paymentStatus: 'refunded' });
  });
});

type Row = [TransitionName, OrderStatus, PaymentStatus, OrderStatus, PaymentStatus];

/** Every legal (transition, from-pair) and its exact result, written out by hand from the spec. */
const EXPECTED: Row[] = [
  ['pay', 'pending', 'awaiting', 'confirmed', 'paid'],
  ['expire', 'pending', 'awaiting', 'cancelled', 'expired'],
  ['cancel', 'pending', 'awaiting', 'cancelled', 'cancelled'],
  ['request_refund', 'confirmed', 'paid', 'confirmed', 'refund_pending'],
  ['retry_refund', 'confirmed', 'refund_failed', 'confirmed', 'refund_pending'],
  ['retry_refund', 'cancelled', 'refund_failed', 'cancelled', 'refund_pending'],
  ['late_payment_refund', 'cancelled', 'expired', 'cancelled', 'refund_pending'],
  ['late_payment_refund', 'cancelled', 'cancelled', 'cancelled', 'refund_pending'],
  ['refund_succeeded', 'confirmed', 'refund_pending', 'cancelled', 'refunded'],
  ['refund_succeeded', 'cancelled', 'refund_pending', 'cancelled', 'refunded'],
  ['refund_succeeded', 'confirmed', 'refund_failed', 'cancelled', 'refunded'],
  ['refund_succeeded', 'cancelled', 'refund_failed', 'cancelled', 'refunded'],
  ['refund_failed', 'confirmed', 'refund_pending', 'confirmed', 'refund_failed'],
  ['refund_failed', 'cancelled', 'refund_pending', 'cancelled', 'refund_failed'],
];

describe('transition table (exact results)', () => {
  it.each(EXPECTED)('%s: %s/%s → %s/%s', (t, fromOrder, fromPayment, toOrder, toPayment) => {
    expect(nextPair({ orderStatus: fromOrder, paymentStatus: fromPayment }, t))
      .toEqual({ orderStatus: toOrder, paymentStatus: toPayment });
  });

  it('lists every declared from-pair, and every other (transition, allowed pair) is rejected', () => {
    const declared = names.flatMap((t) => TRANSITIONS[t].from.map((f) => `${t}:${f.orderStatus}/${f.paymentStatus}`));
    expect(EXPECTED.map(([t, o, p]) => `${t}:${o}/${p}`).sort()).toEqual(declared.sort());
    const legal = new Set(declared);
    for (const t of names) {
      for (const from of ALLOWED_STATUS_PAIRS) {
        if (!legal.has(`${t}:${from.orderStatus}/${from.paymentStatus}`)) expect(nextPair(from, t)).toBeNull();
      }
    }
  });
});
