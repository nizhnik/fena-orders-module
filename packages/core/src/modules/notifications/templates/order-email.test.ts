import type { OrderDetailDto } from '@fena/contracts';
import { describe, expect, it } from 'vitest';
import { renderOrderEmail } from './order-email.js';

const line = (name: string, quantity: number, unit: number) => ({
  productId: 'p', productName: name, category: null, unitPriceMinor: unit, quantity,
  subtotalMinor: unit * quantity, discountMinor: 0, netMinor: unit * quantity, vatMinor: 0, totalMinor: unit * quantity,
});

const detail = (name = 'Widget'): OrderDetailDto => ({
  id: 'o1', reference: 'FN-000123', createdAt: '2026-01-01T00:00:00.000Z', currency: 'GBP', totalMinor: 7196,
  orderStatus: 'confirmed', paymentStatus: 'paid', deliveryCountry: 'GB', vatRateBp: 2000, couponCode: 'WELCOME10',
  couponBp: 1000, lines: [line(name, 2, 2500), line('Gadget', 1, 1000)], subtotalMinor: 6000, discountMinor: 600,
  netMinor: 5400, vatMinor: 1796, expiresAt: '2026-01-01T00:10:00.000Z', paidAt: null, cancelledAt: null,
  paymentAttempts: [], refunds: [], notifications: [], events: [], allowedActions: [],
});

describe('renderOrderEmail', () => {
  it('renders reference, lines, discount, VAT label and total in html and text', () => {
    const mail = renderOrderEmail(detail(), 'order_confirmation', 'Ann');
    expect(mail.subject).toBe('Order FN-000123 confirmed');
    for (const body of [mail.html, mail.text]) {
      expect(body).toContain('FN-000123');
      expect(body).toContain('Widget');
      expect(body).toContain('× 2');
      expect(body).toContain('Gadget');
      expect(body).toContain('£6.00');
      expect(body).toContain('VAT (20%)');
      expect(body).toContain('£71.96');
    }
  });

  it('uses the refund subject for refund_confirmation', () => {
    expect(renderOrderEmail(detail(), 'refund_confirmation', 'Ann').subject)
      .toBe('Refund for order FN-000123 completed');
  });

  it('escapes interpolated values', () => {
    const mail = renderOrderEmail(detail('<b>x</b>'), 'order_confirmation', '<i>Ann</i>');
    expect(mail.html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(mail.html).not.toContain('<b>x</b>');
    expect(mail.html).not.toContain('<i>Ann</i>');
  });
});
