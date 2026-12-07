import { AppShell, Anchor, Burger, Button, Group, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconLogout } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { BasketButton, CustomerChip, SignOutButton } from './header-parts';
import { useSession } from '../api/session';
import { useCustomerSession } from '../features/session/useCustomerSession';
import { closeBasketDrawer, openBasketDrawer, useBasketDrawerOpened } from '../features/shop/basket-drawer';
import { BasketDrawer } from '../features/shop/BasketDrawer';
import { useBasket } from '../features/shop/useBasket';

type AppLayoutProps = {
  /** Dev panel toggle/content slot (development only). */
  devPanel?: ReactNode;
};

export function AppLayout({ devPanel }: AppLayoutProps) {
  const [menuOpened, { toggle, close }] = useDisclosure(false);
  const { customer } = useSession();
  const { signOut } = useCustomerSession();
  const { count } = useBasket();
  const basketOpened = useBasketDrawerOpened();

  const endSession = () => {
    close();
    closeBasketDrawer();
    signOut();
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
            {/* First in the right-aligned group: when it appears it grows leftwards and moves nothing else. */}
            {devPanel}
            <Group visibleFrom="sm"><CustomerChip customer={customer} /></Group>
            <BasketButton count={count} onClick={() => { close(); openBasketDrawer(); }} />
            {customer && <Group visibleFrom="sm"><SignOutButton onSignOut={endSession} /></Group>}
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="md">
        <Anchor component={Link} to="/orders" onClick={close} mb="md">Orders</Anchor>
        {customer && <Text size="sm" mb="xs">{customer.name} · {customer.orderCurrency}</Text>}
        {customer && <Button variant="light" color="gray" leftSection={<IconLogout size={16} />} onClick={endSession}>Sign out</Button>}
      </AppShell.Navbar>
      <AppShell.Main><Outlet /></AppShell.Main>
      <BasketDrawer opened={basketOpened} onClose={closeBasketDrawer} />
    </AppShell>
  );
}
