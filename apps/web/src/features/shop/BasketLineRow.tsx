import { ActionIcon, Badge, Button, Group, NumberInput, Stack, Text } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { MAX_QUANTITY, MIN_QUANTITY, type BasketLine } from './basket-store';

type BasketLineRowProps = {
  line: BasketLine;
  name: string;
  unavailable?: boolean;
  onQuantity: (productId: string, quantity: number) => void;
  onRemove: (productId: string) => void;
};

export function BasketLineRow({ line, name, unavailable = false, onQuantity, onRemove }: BasketLineRowProps) {
  return (
    <Group justify="space-between" wrap="nowrap" align="flex-start">
      <Stack gap={4}>
        <Group gap="xs"><Text fw={500}>{name}</Text>{unavailable && <Badge color="red" variant="light">Unavailable</Badge>}</Group>
        <Button variant="subtle" color="red" size="compact-xs" onClick={() => onRemove(line.productId)}
          leftSection={<IconTrash size={14} />} aria-label={`Remove ${name}`}>Remove</Button>
      </Stack>
      <Group gap={4} wrap="nowrap">
        <ActionIcon variant="default" aria-label={`Decrease quantity of ${name}`} disabled={line.quantity <= MIN_QUANTITY}
          onClick={() => onQuantity(line.productId, line.quantity - 1)}>−</ActionIcon>
        <NumberInput
          aria-label={`Quantity of ${name}`} w={64} min={MIN_QUANTITY} max={MAX_QUANTITY} hideControls allowDecimal={false}
          value={line.quantity} onChange={(value) => typeof value === 'number' && onQuantity(line.productId, value)}
        />
        <ActionIcon variant="default" aria-label={`Increase quantity of ${name}`} disabled={line.quantity >= MAX_QUANTITY}
          onClick={() => onQuantity(line.productId, line.quantity + 1)}>+</ActionIcon>
      </Group>
    </Group>
  );
}
