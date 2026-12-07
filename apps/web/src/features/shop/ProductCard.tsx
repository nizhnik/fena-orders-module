import type { Availability, Currency, ProductDto } from '@fena/contracts';
import { Badge, Button, Card, Group, Stack, Text } from '@mantine/core';
import { useTimeout } from '@mantine/hooks';
import { IconCheck } from '@tabler/icons-react';
import { useState } from 'react';
import { MoneyText } from '../../components/MoneyText';
import { lowStockCount } from './stock-limit';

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

/** How long the Add button says "Added" after a click. */
export const ADDED_FLASH_MS = 1500;

export function ProductCard({ product, currency, onAdd, limitReached = false }: ProductCardProps) {
  const canAdd = (product.availability === 'in_stock' || product.availability === 'backorder') && !limitReached;
  const lowStock = lowStockCount(product);
  const badge = lowStock === null ? availabilityBadge[product.availability] : { label: `Only ${lowStock} left`, color: 'orange' };
  const [justAdded, setJustAdded] = useState(false);
  const { start } = useTimeout(() => setJustAdded(false), ADDED_FLASH_MS);
  const add = () => {
    onAdd(product.id);
    setJustAdded(true);
    start();
  };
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
          <Button disabled={!canAdd} onClick={add} aria-label={`Add ${product.name} to basket`}
            color={justAdded ? 'green' : undefined} leftSection={justAdded ? <IconCheck size={16} /> : undefined}>
            {limitReached ? 'All stock in basket' : justAdded ? 'Added' : 'Add'}
          </Button>
        </Stack>
      </Stack>
    </Card>
  );
}
