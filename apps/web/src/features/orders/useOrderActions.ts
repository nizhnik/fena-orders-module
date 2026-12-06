import { useAttemptPayment, useCancelOrder, useRequestRefund, useResendNotification } from '../../api/orders';
import { useOrderIntent } from './useOrderIntent';

/** All order mutations for one order page. Approve and Decline are separate intents with separate keys. */
export function useOrderActions(orderId: string, refetch: () => Promise<unknown>) {
  const approve = useOrderIntent(useAttemptPayment(orderId), refetch);
  const decline = useOrderIntent(useAttemptPayment(orderId), refetch);
  const cancel = useOrderIntent(useCancelOrder(orderId), refetch);
  const refund = useOrderIntent(useRequestRefund(orderId), refetch);
  const resend = useOrderIntent(useResendNotification(orderId), refetch);

  const all = [approve, decline, cancel, refund, resend];
  return {
    approve: () => approve.run({ outcome: 'approved' }),
    decline: () => decline.run({ outcome: 'declined' }),
    cancel: () => cancel.run({}),
    refund: () => refund.run({}),
    resend: (notificationId: string) => resend.run({ notificationId }),
    pending: { payment: approve.isPending || decline.isPending, cancel: cancel.isPending, refund: refund.isPending, resend: resend.isPending },
    checking: all.some((intent) => intent.checking),
    error: all.map((intent) => intent.error).find((error) => error != null) ?? null,
  };
}

export type OrderActionsApi = ReturnType<typeof useOrderActions>;
