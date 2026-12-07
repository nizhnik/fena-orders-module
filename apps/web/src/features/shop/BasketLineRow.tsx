import type { Currency } from '@fena/contracts';
import { ActionIcon, Badge, Box, Group, NumberInput, Stack, Text } from '@mantine/core';
import { IconMinus, IconPlus, IconTrash } from '@tabler/icons-react';
import { memo } from 'react';
import { MoneyText } from '../../components/MoneyText';
import { MAX_QUANTITY, MIN_QUANTITY, type BasketLine } from './basket-store';

type BasketLineRowProps = {
  line: BasketLine;
  name: string;
  currency: Currency;
  /** Catalogue unit price (excl. VAT); null when the product is not priced in this currency. */
  unitPriceMinor: number | null;
  /** Line total incl. VAT from the quote; null until priced. */
  totalMinor: number | null;
  /** The line total shown is from the previous quote while the basket is re-priced. */
  updating?: boolean;
  unavailable?: boolean;
  /** Stock limit for this product (defaults to the basket maximum). */
  max?: number;
  /** Show "Only N left" because the stock limit was reached. */
  stockLimited?: boolean;
  onQuantity: (productId: string, quantity: number, max: number) => void;
  onRemove: (productId: string) => void;
};

/** Fixed columns (details · quantity · total · remove) so every row lines up. */
const ROW_GRID = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto 5.5rem auto', alignItems: 'center', columnGap: 12 } as const;

/**
 * Memoised: unchanged lines keep the same `line` object, their quoted total and `updating = false`
 * (only a line whose quantity differs from the quote on screen is re-pricing), so a quantity change
 * re-renders only the line that changed.
 */
export const BasketLineRow = memo(function BasketLineRow({
  line, name, currency, unitPriceMinor, totalMinor, updating = false, unavailable = false, max = MAX_QUANTITY, stockLimited = false, onQuantity, onRemove,
}: BasketLineRowProps) {
  const setQuantity = (quantity: number) => onQuantity(line.productId, quantity, max);
  return (
    <Box style={ROW_GRID} py={6}>
      <Stack gap={2} miw={0}>
        <Text fw={500} lineClamp={2}>{name}</Text>
        <Group gap={6}>
          {unitPriceMinor !== null && (
            <Text size="xs" c="dimmed"><MoneyText amountMinor={unitPriceMinor} currency={currency} inherit /> each</Text>
          )}
          {unavailable && <Badge color="red" variant="light" size="xs">Unavailable</Badge>}
          {stockLimited && <Text size="xs" c="orange.9">Only {max} left</Text>}
        </Group>
      </Stack>
      <Group gap={4} wrap="nowrap">
        <ActionIcon variant="default" size="md" aria-label={`Decrease quantity of ${name}`} disabled={line.quantity <= MIN_QUANTITY}
          onClick={() => setQuantity(line.quantity - 1)}><IconMinus size={14} /></ActionIcon>
        <NumberInput
          aria-label={`Quantity of ${name}`} w={48} size="xs" min={MIN_QUANTITY} max={max} hideControls allowDecimal={false}
          styles={{ input: { textAlign: 'center' } }}
          value={line.quantity} onChange={(value) => typeof value === 'number' && setQuantity(value)}
        />
        <ActionIcon variant="default" size="md" aria-label={`Increase quantity of ${name}`} disabled={line.quantity >= max}
          onClick={() => setQuantity(line.quantity + 1)}><IconPlus size={14} /></ActionIcon>
      </Group>
      <Text ta="right" fw={600} style={{ opacity: updating ? 0.55 : 1, transition: 'opacity 150ms ease' }}>
        {totalMinor === null ? '—' : <MoneyText amountMinor={totalMinor} currency={currency} inherit />}
      </Text>
      <ActionIcon variant="light" color="red" size="md" aria-label={`Remove ${name}`} onClick={() => onRemove(line.productId)}>
        <IconTrash size={16} />
      </ActionIcon>
    </Box>
  );
});
