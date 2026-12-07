import { describe, expect, it } from 'vitest';
import type { OrderStatus, PaymentStatus } from '@fena/contracts';
import { allowedActions } from './allowed-actions.js';

const expiresAt = new Date('2026-01-01T10:10:00Z');
const before = new Date('2026-01-01T10:00:00Z');
const mk = (o: OrderStatus, p: PaymentStatus, now = before, failed = false, totalMinor = 2400) =>
  allowedActions({
    orderStatus: o, paymentStatus: p, expiresAt, now, totalMinor,
    notifications: failed ? [{ status: 'sent' }, { status: 'failed' }] : [{ status: 'sent' }],
  });

describe('allowedActions', () => {
  it('pending/awaiting before expiry', () =>
    expect(mk('pending', 'awaiting')).toEqual(['approve_payment', 'decline_payment', 'cancel']));
  it('pending/awaiting at or after expiry', () => {
    expect(mk('pending', 'awaiting', expiresAt)).toEqual([]);
    expect(mk('pending', 'awaiting', new Date('2026-01-01T11:00:00Z'))).toEqual([]);
  });
  it('paid', () => expect(mk('confirmed', 'paid')).toEqual(['request_refund']));
  it('a paid £0 order offers no refund (nothing was paid)', () =>
    expect(mk('confirmed', 'paid', before, false, 0)).toEqual([]));
  it('refund_failed', () => expect(mk('confirmed', 'refund_failed')).toEqual(['retry_refund']));
  it('expired and cancelled', () => {
    expect(mk('cancelled', 'expired')).toEqual(['reorder']);
    expect(mk('cancelled', 'cancelled')).toEqual(['reorder']);
  });
  it('no actions while refund pending or refunded', () => {
    expect(mk('confirmed', 'refund_pending')).toEqual([]);
    expect(mk('cancelled', 'refunded')).toEqual([]);
  });
  it('appends resend_notification when a notification failed', () =>
    expect(mk('confirmed', 'paid', before, true)).toEqual(['request_refund', 'resend_notification']));
});
