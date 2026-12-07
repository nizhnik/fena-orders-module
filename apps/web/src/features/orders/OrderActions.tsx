import type { OrderDetailDto } from '@fena/contracts';
import { Button, Stack } from '@mantine/core';
import { ConfirmAction } from '../../components/ConfirmAction';
import { notificationTypeLabels } from '../../lib/event-presentation';
import { formatMoney } from '../../lib/format-money';
import type { OrderActionsApi } from './useOrderActions';

type OrderActionsProps = { order: OrderDetailDto; actions: OrderActionsApi; onReorder: () => void };

type ActionName = OrderDetailDto['allowedActions'][number];
/** Actions shown in the summary card; payment actions live in the PaymentPanel. */
const CARD_ACTIONS: ActionName[] = ['cancel', 'request_refund', 'retry_refund', 'resend_notification', 'reorder'];

export const hasCardActions = (order: OrderDetailDto): boolean =>
  order.allowedActions.some((name) => CARD_ACTIONS.includes(name));

/**
 * Full-width buttons under the totals, like Place order on checkout.
 * Renders exactly the actions the server lists in `allowedActions`; never decides on its own.
 */
export function OrderActions({ order, actions, onReorder }: OrderActionsProps) {
  const allowed = (name: ActionName) => order.allowedActions.includes(name);
  const failed = order.notifications.filter((notification) => notification.status === 'failed');
  const refundText = `We will refund ${formatMoney(order.totalMinor, order.currency)} to your original payment method.`;
  const common = { fullWidth: true, size: 'md' } as const;
  return (
    <Stack gap="xs">
      {allowed('reorder') && <Button {...common} onClick={onReorder}>Reorder</Button>}
      {allowed('request_refund') && (
        <ConfirmAction {...common} label="Request refund" variant="default" confirmText={refundText}
          loading={actions.pending.requestRefund} onConfirm={actions.requestRefund} />
      )}
      {allowed('retry_refund') && (
        <ConfirmAction {...common} label="Retry refund" variant="filled" confirmText="We will ask for the refund again."
          loading={actions.pending.retryRefund} onConfirm={actions.retryRefund} />
      )}
      {allowed('resend_notification') && failed.map((notification) => (
        <Button {...common} key={notification.id} variant="light" loading={actions.pending.resend} onClick={() => actions.resend(notification.id)}>
          {failed.length > 1 ? `Resend ${notificationTypeLabels[notification.type].toLowerCase()} email` : 'Resend email'}
        </Button>
      ))}
      {allowed('cancel') && (
        <ConfirmAction {...common} label="Cancel order" variant="light" color="red" confirmText="This order will be cancelled and your items released."
          loading={actions.pending.cancel} onConfirm={actions.cancel} />
      )}
    </Stack>
  );
}
