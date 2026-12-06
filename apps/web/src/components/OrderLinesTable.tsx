import type { Currency, QuoteLineDto } from '@fena/contracts';
import { Card, Group, Stack, Table, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { MoneyText } from './MoneyText';

type OrderLinesTableProps = { lines: QuoteLineDto[]; currency: Currency };

function LinesTable({ lines, currency }: OrderLinesTableProps) {
  return (
    <Table>
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Product</Table.Th>
          <Table.Th ta="right">Unit price</Table.Th>
          <Table.Th ta="right">Qty</Table.Th>
          <Table.Th ta="right">Net</Table.Th>
          <Table.Th ta="right">Total</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {lines.map((line) => (
          <Table.Tr key={line.productId}>
            <Table.Td>{line.productName}</Table.Td>
            <Table.Td ta="right"><MoneyText amountMinor={line.unitPriceMinor} currency={currency} /></Table.Td>
            <Table.Td ta="right">{line.quantity}</Table.Td>
            <Table.Td ta="right"><MoneyText amountMinor={line.netMinor} currency={currency} /></Table.Td>
            <Table.Td ta="right"><MoneyText amountMinor={line.totalMinor} currency={currency} fw={600} /></Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

function LinesCards({ lines, currency }: OrderLinesTableProps) {
  return (
    <Stack gap="xs">
      {lines.map((line) => (
        <Card key={line.productId} withBorder padding="sm">
          <Text fw={600}>{line.productName}</Text>
          <Group justify="space-between" mt={4}>
            <Text size="sm" c="dimmed">
              {line.quantity} × <MoneyText amountMinor={line.unitPriceMinor} currency={currency} />
            </Text>
            <MoneyText amountMinor={line.totalMinor} currency={currency} fw={600} />
          </Group>
        </Card>
      ))}
    </Stack>
  );
}

export function OrderLinesTable(props: OrderLinesTableProps) {
  const isWide = useMediaQuery('(min-width: 48em)');
  return isWide ? <LinesTable {...props} /> : <LinesCards {...props} />;
}
