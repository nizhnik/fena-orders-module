import { orderFixture } from '../test/order-fixtures';
import { orderPollInterval } from './order-polling';

describe('orderPollInterval', () => {
  it('polls every 2 seconds while payment is awaiting', () => {
    expect(orderPollInterval(orderFixture)).toBe(2000);
  });

  it('polls while a refund is pending or an email is queued', () => {
    expect(orderPollInterval({ ...orderFixture, paymentStatus: 'refund_pending' })).toBe(2000);
    const queued = { id: 'n1', type: 'order_confirmation', status: 'queued', attempts: 0, lastError: null, sentAt: null } as const;
    expect(orderPollInterval({ ...orderFixture, paymentStatus: 'paid', notifications: [queued] })).toBe(2000);
  });

  it('stops when nothing is pending, or before the order has loaded', () => {
    expect(orderPollInterval({ ...orderFixture, paymentStatus: 'refunded' })).toBe(false);
    expect(orderPollInterval(undefined)).toBe(false);
  });
});
