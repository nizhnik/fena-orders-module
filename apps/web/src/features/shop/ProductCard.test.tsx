import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { productFixture } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ProductCard } from './ProductCard';

describe('ProductCard', () => {
  it('disables Add and says Not available in EUR when not priced', () => {
    renderWithProviders(
      <ProductCard product={{ ...productFixture, priceMinor: null, availability: 'not_priced' }} currency="EUR" onAdd={vi.fn()} />,
    );
    expect(screen.getByText('Not available in EUR')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add/i })).toBeDisabled();
  });

  it('disables Add when out of stock', () => {
    renderWithProviders(<ProductCard product={{ ...productFixture, availability: 'out_of_stock' }} currency="EUR" onAdd={vi.fn()} />);
    expect(screen.getByText('Out of stock')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add/i })).toBeDisabled();
  });

  it('says how many are left when stock is low', () => {
    renderWithProviders(<ProductCard product={{ ...productFixture, inStock: 2 }} currency="EUR" onAdd={vi.fn()} />);
    expect(screen.getByText('Only 2 left')).toBeInTheDocument();
    expect(screen.queryByText('In stock')).not.toBeInTheDocument();
  });

  it('shows price and adds the product', async () => {
    const onAdd = vi.fn();
    renderWithProviders(<ProductCard product={{ ...productFixture, inStock: 20 }} currency="EUR" onAdd={onAdd} />);
    expect(screen.getByText('In stock')).toBeInTheDocument();
    expect(screen.getByText(/19\.99/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /add/i }));
    expect(onAdd).toHaveBeenCalledWith('p1');
    expect(screen.getByRole('button', { name: /add/i })).toHaveTextContent('Added');
  });

  it('disables Add once the basket holds all the stock', () => {
    renderWithProviders(<ProductCard product={productFixture} currency="EUR" onAdd={vi.fn()} limitReached />);
    expect(screen.getByRole('button', { name: /add/i })).toBeDisabled();
    expect(screen.getByText('All stock in basket')).toBeInTheDocument();
  });
});
