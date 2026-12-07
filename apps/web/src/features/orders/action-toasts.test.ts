import { orderFixture } from '../../test/order-fixtures';
import { actionToasts } from './action-toasts';

describe('actionToasts', () => {
  it('approve: paid → "Payment received"', () => {
    expect(actionToasts.approve({ ...orderFixture, paymentStatus: 'paid' }).title).toBe('Payment received');
  });
  it('approve: an approval that landed after expiry says it is being refunded', () => {
    const toast = actionToasts.approve({ ...orderFixture, orderStatus: 'cancelled', paymentStatus: 'refund_pending' });
    expect(toast).toMatchObject({ title: 'Payment arrived too late', tone: 'info' });
    expect(toast.message).toBe("Payment arrived after the order expired. We're refunding it.");
  });
  it('has no decline toast: the payment panel already says the payment was declined', () => {
    expect('decline' in actionToasts).toBe(false);
  });
});
