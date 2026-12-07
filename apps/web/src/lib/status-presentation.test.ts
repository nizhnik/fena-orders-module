import { NotificationStatus, OrderStatus, PaymentStatus, RefundStatus } from '@fena/contracts';
import { statusPresentation } from './status-presentation';

describe('statusPresentation', () => {
  it.each([
    ['order', OrderStatus],
    ['payment', PaymentStatus],
    ['refund', RefundStatus],
    ['notification', NotificationStatus],
  ] as const)('covers every %s status', (kind, schema) => {
    for (const status of schema.options) {
      const entry = (statusPresentation[kind] as Record<string, { label: string; color: string }>)[status];
      expect(entry?.label).toBeTruthy();
      expect(entry?.color).toBeTruthy();
    }
  });

  it('presents payment statuses as specified', () => {
    const p = statusPresentation.payment;
    expect(p.awaiting).toEqual({ label: 'Awaiting payment', color: 'yellow' });
    expect(p.paid).toEqual({ label: 'Paid', color: 'green' });
    expect(p.expired).toEqual({ label: 'Expired', color: 'gray' });
    expect(p.cancelled).toEqual({ label: 'Payment cancelled', color: 'gray' });
    expect(p.refund_pending).toEqual({ label: 'Refund pending', color: 'blue' });
    expect(p.refund_failed).toEqual({ label: 'Refund failed', color: 'red' });
    expect(p.refunded).toEqual({ label: 'Refunded', color: 'violet' });
  });
});
