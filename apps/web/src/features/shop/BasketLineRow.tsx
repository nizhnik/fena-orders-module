import { ActionIcon, Badge, Button, Group, NumberInput, Stack, Text } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { memo } from 'react';
import { MAX_QUANTITY, MIN_QUANTITY, type BasketLine } from './basket-store';

type BasketLineRowProps = {
  line: BasketLine;
  name: string;
  unavailable?: boolean;
  /** Stock limit for this product (defaults to the basket maximum). */
  max?: number;
  /** Show "Only N left" because the stock limit was reached. */
  stockLimited?: boolean;
  onQuantity: (productId: string, quantity: number, max: number) => void;
  onRemove: (productId: string) => void;
};

/** Memoised: a quantity change re-renders only the line that changed. */
export const BasketLineRow = memo(function BasketLineRow({
  line, name, unavailable = false, max = MAX_QUANTITY, stockLimited = false, onQuantity, onRemove,
}: BasketLineRowProps) {
  const setQuantity = (quantity: number) => onQuantity(line.productId, quantity, max);
  return (
    <Group justify="space-between" wrap="nowrap" align="flex-start">
      <Stack gap={4}>
        <Group gap="xs"><Text fw={500}>{name}</Text>{unavailable && <Badge color="red" variant="light">Unavailable</Badge>}</Group>
        {stockLimited && <Text size="xs" c="orange">Only {max} left</Text>}
        <Button variant="subtle" color="red" size="compact-xs" onClick={() => onRemove(line.productId)}
          leftSection={<IconTrash size={14} />} aria-label={`Remove ${name}`}>Remove</Button>
      </Stack>
      <Group gap={4} wrap="nowrap">
        <ActionIcon variant="default" aria-label={`Decrease quantity of ${name}`} disabled={line.quantity <= MIN_QUANTITY}
          onClick={() => setQuantity(line.quantity - 1)}>−</ActionIcon>
        <NumberInput
          aria-label={`Quantity of ${name}`} w={64} min={MIN_QUANTITY} max={max} hideControls allowDecimal={false}
          value={line.quantity} onChange={(value) => typeof value === 'number' && setQuantity(value)}
        />
        <ActionIcon variant="default" aria-label={`Increase quantity of ${name}`} disabled={line.quantity >= max}
          onClick={() => setQuantity(line.quantity + 1)}>+</ActionIcon>
      </Group>
    </Group>
  );
});
