import type { Availability, Currency, ProductDto } from '@fena/contracts';
import { Badge, Button, Card, Group, Stack, Text } from '@mantine/core';
import { MoneyText } from '../../components/MoneyText';

type ProductCardProps = {
  product: ProductDto;
  currency: Currency;
  onAdd: (productId: string) => void;
  /** The basket already holds all the stock there is. */
  limitReached?: boolean;
};

const availabilityBadge: Record<Availability, { label: string; color: string }> = {
  in_stock: { label: 'In stock', color: 'green' },
  backorder: { label: 'Backorder', color: 'yellow' },
  out_of_stock: { label: 'Out of stock', color: 'red' },
  not_priced: { label: 'Not available', color: 'gray' },
};

export function ProductCard({ product, currency, onAdd, limitReached = false }: ProductCardProps) {
  const canAdd = (product.availability === 'in_stock' || product.availability === 'backorder') && !limitReached;
  const badge = availabilityBadge[product.availability];
  return (
    <Card withBorder padding="md" h="100%">
      <Stack justify="space-between" h="100%">
        <Stack gap="xs">
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <Text fw={600}>{product.name}</Text>
            {product.category && <Badge variant="light" color="blue">{product.category}</Badge>}
          </Group>
          <Text size="sm" c="dimmed">{product.shortDescription}</Text>
        </Stack>
        <Stack gap="xs">
          <Group justify="space-between">
            {product.priceMinor === null
              ? <Text c="dimmed">Not available in {currency}</Text>
              : <MoneyText amountMinor={product.priceMinor} currency={currency} fw={700} />}
            <Badge color={badge.color} variant="dot">{badge.label}</Badge>
          </Group>
          <Button disabled={!canAdd} onClick={() => onAdd(product.id)} aria-label={`Add ${product.name} to basket`}>{limitReached ? 'All stock in basket' : 'Add'}</Button>
        </Stack>
      </Stack>
    </Card>
  );
}
