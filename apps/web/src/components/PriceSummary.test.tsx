import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/render';
import { PriceSummary } from './PriceSummary';

const totals = { subtotalMinor: 10000, discountMinor: 1000, netMinor: 9000, vatMinor: 1800, totalMinor: 10800 };

describe('PriceSummary', () => {
  it('shows VAT with its rate and the discount row', () => {
    renderWithProviders(<PriceSummary totals={totals} currency="GBP" vatRateBp={2000} couponCode="SAVE10" />);
    expect(screen.getByText('VAT (20%)')).toBeInTheDocument();
    expect(screen.getByText(/Discount/)).toBeInTheDocument();
    expect(screen.getByText('-£10.00')).toBeInTheDocument();
    expect(screen.getByText('£108.00')).toBeInTheDocument();
  });

  it('hides the discount row when there is no discount', () => {
    renderWithProviders(
      <PriceSummary totals={{ ...totals, discountMinor: 0, netMinor: 10000 }} currency="EUR" vatRateBp={2300} />,
    );
    expect(screen.queryByText(/Discount/)).not.toBeInTheDocument();
    expect(screen.getByText('VAT (23%)')).toBeInTheDocument();
  });
});
