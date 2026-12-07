import type { OrderSummaryDto } from '@fena/contracts';
import { Anchor, Card, Group, Stack, Table, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { Link } from 'react-router-dom';
import { MoneyText } from '../../components/MoneyText';
import { StatusBadge } from '../../components/StatusBadge';
import { formatDateTime } from '../../lib/format-date';

const Badges = ({ order }: { order: OrderSummaryDto }) => (
  <Group gap="xs">
    <StatusBadge kind="order" status={order.orderStatus} />
    <StatusBadge kind="payment" status={order.paymentStatus} />
  </Group>
);

const Reference = ({ order }: { order: OrderSummaryDto }) => (
  <Anchor component={Link} to={`/orders/${order.id}`} fw={600}>{order.reference}</Anchor>
);

function OrdersTable({ orders }: { orders: OrderSummaryDto[] }) {
  return (
    <Table highlightOnHover verticalSpacing="sm">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Reference</Table.Th><Table.Th>Placed</Table.Th><Table.Th>Order</Table.Th><Table.Th>Payment</Table.Th>
          <Table.Th ta="right">Total</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {orders.map((order) => (
          <Table.Tr key={order.id}>
            <Table.Td><Reference order={order} /></Table.Td>
            <Table.Td c="dimmed">{formatDateTime(order.createdAt)}</Table.Td>
            <Table.Td><StatusBadge kind="order" status={order.orderStatus} /></Table.Td>
            <Table.Td><StatusBadge kind="payment" status={order.paymentStatus} /></Table.Td>
            <Table.Td ta="right"><MoneyText amountMinor={order.totalMinor} currency={order.currency} fw={600} /></Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

function OrdersCards({ orders }: { orders: OrderSummaryDto[] }) {
  return (
    <Stack gap="xs">
      {orders.map((order) => (
        <Card key={order.id} withBorder padding="sm">
          <Group justify="space-between" wrap="nowrap">
            <Reference order={order} />
            <MoneyText amountMinor={order.totalMinor} currency={order.currency} fw={600} />
          </Group>
          <Text size="sm" c="dimmed" mb={6}>{formatDateTime(order.createdAt)}</Text>
          <Badges order={order} />
        </Card>
      ))}
    </Stack>
  );
}

export function OrdersList({ orders }: { orders: OrderSummaryDto[] }) {
  const isWide = useMediaQuery('(min-width: 48em)');
  return isWide ? <OrdersTable orders={orders} /> : <OrdersCards orders={orders} />;
}
