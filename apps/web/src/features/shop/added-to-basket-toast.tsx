import { Button, Group, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { showToast } from '../../lib/toast';
import { openBasketDrawer } from './basket-drawer';

export const ADDED_TOAST_ID = 'added-to-basket';

/** Shopify/ASOS-style confirmation: names the product and offers the basket, without blocking more adds. */
export function showAddedToBasket(productName: string): void {
  const viewBasket = () => {
    notifications.hide(ADDED_TOAST_ID);
    openBasketDrawer();
  };
  showToast({
    id: ADDED_TOAST_ID,
    title: 'Added to basket',
    message: (
      <Group justify="space-between" wrap="nowrap" gap="xs">
        <Text size="sm">{productName}</Text>
        <Button size="compact-xs" variant="light" onClick={viewBasket}>View basket</Button>
      </Group>
    ),
  });
}
