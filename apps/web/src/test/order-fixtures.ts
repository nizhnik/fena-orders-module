import type { OrderDetailDto, OrderSummaryDto } from '@fena/contracts';

export const orderLine = {
  productId: 'p1', productName: 'Desk lamp', category: 'furniture', unitPriceMinor: 1999, quantity: 2,
  subtotalMinor: 3998, discountMinor: 0, netMinor: 3998, vatMinor: 920, totalMinor: 4918,
} as const;

export const orderFixture: OrderDetailDto = {
  id: 'o1', reference: 'FEN-000001', createdAt: '2026-12-07T10:00:00.000Z', currency: 'EUR', totalMinor: 4918,
  orderStatus: 'pending', paymentStatus: 'awaiting', deliveryCountry: 'IE', vatRateBp: 2300,
  couponCode: null, couponBp: null, lines: [{ ...orderLine }], subtotalMinor: 3998, discountMinor: 0, netMinor: 3998,
  vatMinor: 920, expiresAt: '2099-12-07T10:10:00.000Z', paidAt: null, cancelledAt: null,
  paymentAttempts: [], refunds: [], notifications: [], events: [], allowedActions: [],
};

export const summaryFixture = (n: number, extra: Partial<OrderSummaryDto> = {}): OrderSummaryDto => ({
  id: `o${n}`, reference: `FEN-00000${n}`, createdAt: '2026-12-07T10:00:00.000Z', currency: 'EUR', totalMinor: 4918,
  orderStatus: 'confirmed', paymentStatus: 'paid', ...extra,
});

export const failure = (code: string, status: number) =>
  new Response(JSON.stringify({ error: { code, message: 'x' } }), { status });
export const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
