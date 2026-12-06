import { AppShell, Anchor, Burger, Button, Group, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import type { ReactNode } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { BasketButton, CustomerChip } from './header-parts';
import { useEndSession, useSession } from '../api/session';

type AppLayoutProps = {
  /** Basket line count; wired to useBasket in the shop feature. */
  basketCount?: number;
  onOpenBasket?: () => void;
  /** Dev panel toggle/content slot (development only). */
  devPanel?: ReactNode;
};

export function AppLayout({ basketCount = 0, onOpenBasket, devPanel }: AppLayoutProps) {
  const [menuOpened, { toggle, close }] = useDisclosure(false);
  const { customer } = useSession();
  const endSession = useEndSession();
  const navigate = useNavigate();

  const switchCustomer = () => {
    close();
    endSession();
    navigate('/');
  };

  return (
    <AppShell header={{ height: 60 }} navbar={{ width: 260, breakpoint: 'sm', collapsed: { desktop: true, mobile: !menuOpened } }} padding="md">
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="md" wrap="nowrap">
            <Burger opened={menuOpened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Toggle menu" />
            <Anchor component={Link} to="/products" fw={700} size="lg" underline="never">Fena Shop</Anchor>
            <Anchor component={Link} to="/orders" visibleFrom="sm">Orders</Anchor>
          </Group>
          <Group gap="md" wrap="nowrap">
            <Group visibleFrom="sm" gap="md"><CustomerChip customer={customer} onSwitch={switchCustomer} /></Group>
            <BasketButton count={basketCount} onClick={() => { close(); onOpenBasket?.(); }} />
            {devPanel}
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="md">
        <Anchor component={Link} to="/orders" onClick={close} mb="md">Orders</Anchor>
        {customer && <Text size="sm" mb="xs">{customer.name} · {customer.orderCurrency}</Text>}
        {customer && <Button variant="light" onClick={switchCustomer}>Switch customer</Button>}
      </AppShell.Navbar>
      <AppShell.Main><Outlet /></AppShell.Main>
    </AppShell>
  );
}
