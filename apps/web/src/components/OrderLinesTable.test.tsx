import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/render';
import { OrderLinesTable } from './OrderLinesTable';

const lines = [{
  productId: 'p1', productName: 'Oak chair', category: 'furniture' as const, unitPriceMinor: 5000, quantity: 2,
  subtotalMinor: 10000, discountMinor: 0, netMinor: 10000, vatMinor: 2000, totalMinor: 12000,
}];

describe('OrderLinesTable', () => {
  const original = window.matchMedia;
  afterEach(() => { window.matchMedia = original; });

  it('renders stacked cards on narrow screens', () => {
    renderWithProviders(<OrderLinesTable lines={lines} currency="GBP" />);
    expect(screen.getByText('Oak chair')).toBeInTheDocument();
    expect(screen.getByText('£120.00')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('renders a table on wide screens', () => {
    window.matchMedia = (query) => ({ ...original(query), matches: query.includes('48em') });
    renderWithProviders(<OrderLinesTable lines={lines} currency="GBP" />);
    expect(screen.getByRole('table')).toBeInTheDocument();
  });
});
