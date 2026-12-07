import type { OrderDetailDto } from '@fena/contracts';
import type { Toast } from '../../lib/toast';

/** Confirmation shown after each order action succeeds; the page itself also updates to the new status. */
export const actionToasts = {
  approve: (order: OrderDetailDto): Toast => order.paymentStatus === 'paid'
    ? { title: 'Payment received', message: `Order ${order.reference} is confirmed. A confirmation email is on its way.` }
    : { title: 'Payment recorded', message: `Order ${order.reference} has been updated.`, tone: 'info' },
  decline: (): Toast => ({ title: 'Payment declined', message: 'Nothing was charged. You can try again.', tone: 'info' }),
  cancel: (order: OrderDetailDto): Toast => ({ title: 'Order cancelled', message: `Order ${order.reference} is cancelled and its items released.` }),
  requestRefund: (order: OrderDetailDto): Toast => ({ title: 'Refund requested', message: `We will email you when order ${order.reference} is refunded.` }),
  retryRefund: (order: OrderDetailDto): Toast => ({ title: 'Refund requested again', message: `We will email you when order ${order.reference} is refunded.` }),
  resend: (): Toast => ({ title: 'Email queued', message: 'We will send it again shortly.' }),
  placed: (order: OrderDetailDto): Toast => order.paymentStatus === 'paid'
    ? { title: 'Order placed', message: `Order ${order.reference} is confirmed.` }
    : { title: 'Order placed', message: `Order ${order.reference} is waiting for payment.` },
  reordered: (order: OrderDetailDto): Toast => ({ title: 'Basket refilled', message: `Items from order ${order.reference} are in your basket.` }),
};
