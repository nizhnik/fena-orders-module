import { AppShell, Anchor, Group } from '@mantine/core';
import type { ReactNode } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { BasketButton, CustomerMenu } from './header-parts';
import { useSession } from '../api/session';
import { useCustomerSession } from '../features/session/useCustomerSession';
import { closeBasketDrawer, openBasketDrawer, useBasketDrawerOpened } from '../features/shop/basket-drawer';
import { BasketDrawer } from '../features/shop/BasketDrawer';
import { useBasket } from '../features/shop/useBasket';

type AppLayoutProps = {
  /** Dev panel toggle/content slot (development only). */
  devPanel?: ReactNode;
};

/** Header: logo on the left; dev tools, Orders, Basket and the customer menu on the right. */
export function AppLayout({ devPanel }: AppLayoutProps) {
  const { customer } = useSession();
  const { signOut } = useCustomerSession();
  const { count } = useBasket();
  const basketOpened = useBasketDrawerOpened();

  const endSession = () => {
    closeBasketDrawer();
    signOut();
  };

  return (
    <AppShell header={{ height: 60 }} padding="md">
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Anchor component={Link} to="/products" fw={700} size="lg" underline="never" style={{ whiteSpace: 'nowrap' }}>Fena Shop</Anchor>
          <Group gap="sm" wrap="nowrap">
            {/* First in the right-aligned group: when it appears it grows leftwards and moves nothing else. */}
            {devPanel}
            <Anchor component={Link} to="/orders" c="dark" fw={500} size="sm" px="xs" visibleFrom="sm">Orders</Anchor>
            <BasketButton count={count} onClick={openBasketDrawer} />
            {customer && <CustomerMenu customer={customer} basketCount={count} onOpenBasket={openBasketDrawer} onSignOut={endSession} />}
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Main><Outlet /></AppShell.Main>
      <BasketDrawer opened={basketOpened} onClose={closeBasketDrawer} />
    </AppShell>
  );
}
