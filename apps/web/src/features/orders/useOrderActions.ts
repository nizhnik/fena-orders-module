import type { OrderDetailDto } from '@fena/contracts';
import { useAttemptPayment, useCancelOrder, useRequestRefund, useResendNotification } from '../../api/orders';
import { actionToasts } from './action-toasts';
import { useOrderIntent } from './useOrderIntent';

/** All order mutations for one order page; each intent keys its idempotency key by action + target + state. */
export function useOrderActions(order: OrderDetailDto, refetch: () => Promise<unknown>) {
  const state = `${order.orderStatus}/${order.paymentStatus}`;
  const signature = (action: string, target: string = order.id) => `${action}:${target}:${state}`;

  const approve = useOrderIntent(useAttemptPayment(order.id), refetch, () => signature('approve_payment'), actionToasts.approve);
  const decline = useOrderIntent(useAttemptPayment(order.id), refetch, () => signature('decline_payment'), actionToasts.decline);
  const cancel = useOrderIntent(useCancelOrder(order.id), refetch, () => signature('cancel'), actionToasts.cancel);
  const requestRefund = useOrderIntent(useRequestRefund(order.id), refetch, () => signature('request_refund'), actionToasts.requestRefund);
  const retryRefund = useOrderIntent(useRequestRefund(order.id), refetch, () => signature('retry_refund'), actionToasts.retryRefund);
  const resend = useOrderIntent(useResendNotification(order.id), refetch, ({ notificationId }) => {
    const note = order.notifications.find((n) => n.id === notificationId);
    return signature('resend_notification', `${notificationId}:${note?.status}:${note?.attempts}`);
  }, actionToasts.resend);

  const all = [approve, decline, cancel, requestRefund, retryRefund, resend];
  return {
    approve: () => approve.run({ outcome: 'approved' }),
    decline: () => decline.run({ outcome: 'declined' }),
    cancel: () => cancel.run({}),
    requestRefund: () => requestRefund.run({}),
    retryRefund: () => retryRefund.run({}),
    resend: (notificationId: string) => resend.run({ notificationId }),
    pending: {
      payment: approve.isPending || decline.isPending,
      cancel: cancel.isPending,
      requestRefund: requestRefund.isPending,
      retryRefund: retryRefund.isPending,
      resend: resend.isPending,
    },
    checking: all.some((intent) => intent.checking),
    error: all.map((intent) => intent.error).find((error) => error != null) ?? null,
  };
}

export type OrderActionsApi = ReturnType<typeof useOrderActions>;
