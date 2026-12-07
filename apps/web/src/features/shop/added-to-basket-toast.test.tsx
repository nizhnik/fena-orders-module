import { act, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../test/render';
import { showAddedToBasket } from './added-to-basket-toast';
import { closeBasketDrawer, useBasketDrawerOpened } from './basket-drawer';

afterEach(() => closeBasketDrawer());

describe('showAddedToBasket', () => {
  it('names the product, and View basket opens the basket drawer', async () => {
    renderWithProviders(<div />);
    const drawer = renderHook(() => useBasketDrawerOpened());
    act(() => showAddedToBasket('Oak Dining Chair'));
    expect(await screen.findByText('Added to basket')).toBeInTheDocument();
    expect(screen.getByText('Oak Dining Chair')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'View basket' }));
    expect(drawer.result.current).toBe(true);
  });

  it('replaces the previous toast instead of stacking', async () => {
    renderWithProviders(<div />);
    act(() => showAddedToBasket('Oak Dining Chair'));
    act(() => showAddedToBasket('Walnut Desk'));
    expect(await screen.findByText('Walnut Desk')).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getAllByText('Added to basket')).toHaveLength(1));
  });
});
