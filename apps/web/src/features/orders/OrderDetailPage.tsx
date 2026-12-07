import type { OrderDetailDto } from '@fena/contracts';
import { Alert, Card, Grid, Group, Stack, Text, Title } from '@mantine/core';
import { useParams } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { ErrorAlert } from '../../components/ErrorAlert';
import { LoadingState } from '../../components/LoadingState';
import { OrderLinesTable } from '../../components/OrderLinesTable';
import { PageHeader } from '../../components/PageHeader';
import { PriceSummary } from '../../components/PriceSummary';
import { StatusBadge } from '../../components/StatusBadge';
import { formatDateTime } from '../../lib/format-date';
import { NotificationStatus } from './NotificationStatus';
import { hasCardActions, OrderActions } from './OrderActions';
import { OrderTimeline } from './OrderTimeline';
import { PaymentPanel } from './PaymentPanel';
import { useOrderActions } from './useOrderActions';
import { useOrderDetail } from './useOrderDetail';
import { useReorder } from './useReorder';

function OrderView({ order, refetch }: { order: OrderDetailDto; refetch: () => Promise<unknown> }) {
  const actions = useOrderActions(order, refetch);
  const reorder = useReorder(order);
  return (
    <Stack>
      <PageHeader
        title={order.reference}
        subtitle={`Placed ${formatDateTime(order.createdAt)}`}
        actions={<Group gap="xs"><StatusBadge kind="order" status={order.orderStatus} /><StatusBadge kind="payment" status={order.paymentStatus} /></Group>}
      />
      {actions.checking && <Alert color="blue" role="status">Checking payment status…</Alert>}
      {actions.error && <ErrorAlert error={actions.error} />}
      {order.allowedActions.includes('approve_payment') && <PaymentPanel order={order} actions={actions} onExpired={() => void refetch()} />}
      <Grid gap="lg">
        <Grid.Col span={{ base: 12, md: 7 }}>
          <OrderLinesTable lines={order.lines} currency={order.currency} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Card withBorder>
            <Stack>
              <PriceSummary totals={order} currency={order.currency} vatRateBp={order.vatRateBp} couponCode={order.couponCode} />
              {hasCardActions(order) && <OrderActions order={order} actions={actions} onReorder={reorder} />}
            </Stack>
          </Card>
        </Grid.Col>
      </Grid>
      <Title order={2} size="h4">Emails</Title>
      <NotificationStatus notifications={order.notifications} />
      <Title order={2} size="h4">Timeline</Title>
      {order.events.length === 0 ? <Text c="dimmed" size="sm">No activity yet.</Text> : <OrderTimeline events={order.events} />}
    </Stack>
  );
}

function OrderLoader({ id }: { id: string }) {
  const { order, isLoading, notFound, error, refetch } = useOrderDetail(id);
  if (notFound) return <OrderNotFound />;
  if (isLoading) return <LoadingState label="Loading order" />;
  if (!order) return <ErrorAlert error={error} onRetry={() => void refetch()} />;
  return <OrderView order={order} refetch={refetch} />;
}

const OrderNotFound = () => (
  <EmptyState title="Order not found" description="It may belong to another customer." action={{ label: 'Back to orders', to: '/orders' }} />
);

export function OrderDetailPage() {
  const { id } = useParams();
  return id ? <OrderLoader id={id} /> : <OrderNotFound />;
}
