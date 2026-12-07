import type { CustomerDto } from '@fena/contracts';
import { Badge, Button, Group, Indicator } from '@mantine/core';
import { IconLogout, IconShoppingBag } from '@tabler/icons-react';

export function CustomerChip({ customer, onSignOut }: { customer: CustomerDto | null; onSignOut: () => void }) {
  if (!customer) return null;
  return (
    <Group gap="xs" wrap="nowrap">
      <Badge variant="light" size="lg" tt="none">{customer.name} · {customer.orderCurrency}</Badge>
      <Button variant="subtle" color="gray" size="compact-sm" leftSection={<IconLogout size={14} />} onClick={onSignOut}>Sign out</Button>
    </Group>
  );
}

export function BasketButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <Indicator label={count} disabled={count === 0} size={16} offset={4}>
      <Button variant="default" leftSection={<IconShoppingBag size={16} />} onClick={onClick}>Basket</Button>
    </Indicator>
  );
}
