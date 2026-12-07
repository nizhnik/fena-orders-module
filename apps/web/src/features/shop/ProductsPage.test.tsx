import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, vi } from 'vitest';
import { setSession } from '../../api/session-store';
import { customerFixture, productFixture } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ProductsPage } from './ProductsPage';

const items = [
  { ...productFixture, id: 'chair', name: 'Oak Dining Chair', category: 'furniture' as const },
  { ...productFixture, id: 'kb', name: 'Mechanical Keyboard', category: 'electronics' as const },
  { ...productFixture, id: 'phones', name: 'Headphones', category: 'electronics' as const, availability: 'out_of_stock' as const },
];

beforeEach(() => {
  setSession('tok', customerFixture);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ items }))));
});
afterEach(() => vi.unstubAllGlobals());

const cardNames = () => screen.queryAllByRole('button', { name: /^Add .* to basket$/ }).map((button) => button.getAttribute('aria-label'));

describe('ProductsPage filters', () => {
  it('narrows the catalogue by search, category and availability', async () => {
    renderWithProviders(<ProductsPage />);
    await screen.findByText('Oak Dining Chair');
    await userEvent.click(screen.getByRole('radio', { name: 'Electronics' }));
    expect(cardNames()).toEqual(['Add Mechanical Keyboard to basket', 'Add Headphones to basket']);
    await userEvent.click(screen.getByRole('switch', { name: 'Available only' }));
    expect(cardNames()).toEqual(['Add Mechanical Keyboard to basket']);
    await userEvent.click(screen.getByRole('radio', { name: 'All' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Search products' }), 'oak');
    expect(cardNames()).toEqual(['Add Oak Dining Chair to basket']);
  });

  it('offers to clear filters when nothing matches', async () => {
    renderWithProviders(<ProductsPage />);
    await screen.findByText('Oak Dining Chair');
    await userEvent.type(screen.getByRole('textbox', { name: 'Search products' }), 'sofa');
    expect(screen.getByText('No products match')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(cardNames()).toHaveLength(3);
    expect(screen.getByRole('textbox', { name: 'Search products' })).toHaveValue('');
  });
});
