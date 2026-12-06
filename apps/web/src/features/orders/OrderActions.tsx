import type { OrderDetailDto } from '@fena/contracts';
import { Button, Group } from '@mantine/core';
import { ConfirmAction } from '../../components/ConfirmAction';
import { notificationTypeLabels } from '../../lib/event-presentation';
import { formatMoney } from '../../lib/format-money';
import type { OrderActionsApi } from './useOrderActions';

type OrderActionsProps = { order: OrderDetailDto; actions: OrderActionsApi; onReorder: () => void };

/** Renders exactly the actions the server lists in `allowedActions`; never decides on its own. */
export function OrderActions({ order, actions, onReorder }: OrderActionsProps) {
  const allowed = (name: OrderDetailDto['allowedActions'][number]) => order.allowedActions.includes(name);
  const failed = order.notifications.filter((notification) => notification.status === 'failed');
  const refundText = `We will refund ${formatMoney(order.totalMinor, order.currency)} to your original payment method.`;
  return (
    <Group>
      {allowed('cancel') && (
        <ConfirmAction label="Cancel order" confirmText="This order will be cancelled and your items released." color="red"
          loading={actions.pending.cancel} onConfirm={actions.cancel} />
      )}
      {allowed('request_refund') && (
        <ConfirmAction label="Request refund" confirmText={refundText}
          loading={actions.pending.requestRefund} onConfirm={actions.requestRefund} />
      )}
      {allowed('retry_refund') && (
        <ConfirmAction label="Retry refund" confirmText="We will ask for the refund again."
          loading={actions.pending.retryRefund} onConfirm={actions.retryRefund} />
      )}
      {allowed('resend_notification') && failed.map((notification) => (
        <Button key={notification.id} variant="light" loading={actions.pending.resend} onClick={() => actions.resend(notification.id)}>
          {failed.length > 1 ? `Resend ${notificationTypeLabels[notification.type].toLowerCase()} email` : 'Resend email'}
        </Button>
      ))}
      {allowed('reorder') && <Button onClick={onReorder}>Reorder</Button>}
    </Group>
  );
}
