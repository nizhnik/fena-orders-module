import type { OrderDetailDto } from '@fena/contracts';
import { Alert, Button, Card, Group, Stack, Text } from '@mantine/core';
import { ExpiryCountdown } from '../../components/ExpiryCountdown';
import type { OrderActionsApi } from './useOrderActions';

type PaymentPanelProps = {
  order: OrderDetailDto;
  actions: OrderActionsApi;
  onExpired: () => void;
};

export function PaymentPanel({ order, actions, onExpired }: PaymentPanelProps) {
  const lastAttempt = order.paymentAttempts[order.paymentAttempts.length - 1];
  const declined = lastAttempt?.outcome === 'declined';
  const busy = actions.pending.payment;
  return (
    <Card withBorder padding="md" aria-label="Payment">
      <Stack gap="sm">
        <Text fw={600}>Authorise in your bank app</Text>
        {declined && <Alert color="orange" role="status">Payment declined — try again</Alert>}
        <Text size="sm">Time left to pay: <ExpiryCountdown expiresAt={order.expiresAt} onExpired={onExpired} /></Text>
        <Group>
          {order.allowedActions.includes('approve_payment') && (
            <Button onClick={actions.approve} loading={busy} disabled={busy}>Approve</Button>
          )}
          {order.allowedActions.includes('decline_payment') && (
            <Button variant="default" onClick={actions.decline} disabled={busy}>Decline</Button>
          )}
        </Group>
      </Stack>
    </Card>
  );
}
