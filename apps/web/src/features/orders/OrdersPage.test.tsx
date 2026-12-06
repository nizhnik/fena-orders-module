import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import { setSession } from '../../api/session-store';
import { customerFixture } from '../../test/fixtures';
import { failure, ok, summaryFixture } from '../../test/order-fixtures';
import { renderWithProviders } from '../../test/render';
import { OrdersPage } from './OrdersPage';

function stubApi(handler: (url: string) => Response) {
  const fetchMock = vi.fn(async (url: string) => handler(url));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const renderPage = (route = '/orders') => renderWithProviders(
  <Routes>
    <Route path="/orders" element={<OrdersPage />} />
    <Route path="/orders/:id" element={<p>Order page</p>} />
    <Route path="/products" element={<p>Products page</p>} />
  </Routes>,
  { route },
);

beforeEach(() => setSession('tok', customerFixture));
afterEach(() => vi.unstubAllGlobals());

describe('OrdersPage', () => {
  it('lists orders with both status badges and loads more with the cursor', async () => {
    const fetchMock = stubApi((url) => (url.includes('cursor=c1')
      ? ok({ items: [summaryFixture(2)], nextCursor: null })
      : ok({ items: [summaryFixture(1)], nextCursor: 'c1' })));
    renderPage();
    expect(await screen.findAllByText('FEN-000001')).not.toHaveLength(0);
    expect(screen.getAllByText('Confirmed').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Paid').length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findAllByText('FEN-000002')).not.toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('applies filters from the URL to the request', async () => {
    const fetchMock = stubApi(() => ok({ items: [summaryFixture(1)], nextCursor: null }));
    renderPage('/orders?paymentStatus=refunded');
    await screen.findAllByText('FEN-000001');
    expect(String(fetchMock.mock.calls[0]![0])).toContain('paymentStatus=refunded');
  });

  it('shows an empty state linking to products', async () => {
    stubApi(() => ok({ items: [], nextCursor: null }));
    renderPage();
    expect(await screen.findByRole('link', { name: 'Browse products' })).toBeInTheDocument();
  });

  it('shows an error alert when loading fails', async () => {
    stubApi(() => failure('INTERNAL', 500));
    renderPage();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
