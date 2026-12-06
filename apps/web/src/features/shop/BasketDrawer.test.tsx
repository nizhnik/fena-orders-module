import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, vi } from 'vitest';
import { setSession } from '../../api/session-store';
import { customerFixture, productFixture } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { writeBasket } from './basket-store';
import { BasketDrawer } from './BasketDrawer';

const quote = {
  currency: 'EUR', vatRateBp: 2300, couponCode: null, couponBp: null,
  lines: [{ productId: 'p1', productName: 'Desk lamp', category: 'furniture', unitPriceMinor: 1999, quantity: 2,
    subtotalMinor: 3998, discountMinor: 0, netMinor: 3998, vatMinor: 920, totalMinor: 4918 }],
  subtotalMinor: 3998, discountMinor: 0, netMinor: 3998, vatMinor: 920, totalMinor: 4918,
};

function stubApi(quoteResponse: Response) {
  const fetchMock = vi.fn(async (url: string) =>
    url.endsWith('/products') ? new Response(JSON.stringify({ items: [productFixture] })) : quoteResponse.clone());
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  setSession('tok', customerFixture);
  writeBasket(customerFixture.id, [{ productId: 'p1', quantity: 2 }]);
});
afterEach(() => vi.unstubAllGlobals());

describe('BasketDrawer', () => {
  it('shows the live quote and enables Checkout', async () => {
    stubApi(new Response(JSON.stringify(quote)));
    renderWithProviders(<BasketDrawer opened onClose={() => undefined} />);
    expect(await screen.findByLabelText('Price summary')).toBeInTheDocument();
    expect(screen.getByText('Desk lamp')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Checkout' })).toBeEnabled();
  });

  it('shows the quote error, disables Checkout and keeps Remove available', async () => {
    stubApi(new Response(JSON.stringify({ error: { code: 'OUT_OF_STOCK', message: 'x', details: { productName: 'Desk lamp' } } }), { status: 409 }));
    renderWithProviders(<BasketDrawer opened onClose={() => undefined} />);
    expect(await screen.findByText('Desk lamp is out of stock.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Checkout' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Remove Desk lamp' }));
    expect(screen.getByText('Your basket is empty')).toBeInTheDocument();
  });
});
