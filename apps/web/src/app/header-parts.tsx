import type { CustomerDto } from '@fena/contracts';
import { Avatar, Badge, Button, Group, Indicator, Menu, Text, UnstyledButton } from '@mantine/core';
import { IconChevronDown, IconLogout, IconReceipt, IconShoppingBag } from '@tabler/icons-react';
import { Link } from 'react-router-dom';

const initials = (name: string): string =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');

type CustomerMenuProps = { customer: CustomerDto; basketCount: number; onOpenBasket: () => void; onSignOut: () => void };

/** Customer avatar + name; the dropdown repeats the header's Orders and Basket (same names) and holds Sign out. */
export function CustomerMenu({ customer, basketCount, onOpenBasket, onSignOut }: CustomerMenuProps) {
  return (
    <Menu position="bottom-end" width={240} shadow="md">
      <Menu.Target>
        <UnstyledButton aria-label="Account menu">
          <Group gap={8} wrap="nowrap">
            <Avatar size={32} radius="xl" color="indigo">{initials(customer.name)}</Avatar>
            <Text size="sm" fw={500} visibleFrom="sm">{customer.name}</Text>
            <IconChevronDown size={14} />
          </Group>
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{customer.email} · {customer.deliveryCountry} · {customer.orderCurrency}</Menu.Label>
        <Menu.Item component={Link} to="/orders" leftSection={<IconReceipt size={16} />}>Orders</Menu.Item>
        <Menu.Item leftSection={<IconShoppingBag size={16} />} onClick={onOpenBasket}
          rightSection={basketCount > 0 ? <Badge size="sm" circle>{basketCount}</Badge> : null}>Basket</Menu.Item>
        <Menu.Divider />
        <Menu.Item color="red" leftSection={<IconLogout size={16} />} onClick={onSignOut}>Sign out</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

export function BasketButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <Indicator label={count} disabled={count === 0} size={16} offset={4}>
      <Button variant="default" leftSection={<IconShoppingBag size={16} />} onClick={onClick}>Basket</Button>
    </Indicator>
  );
}
