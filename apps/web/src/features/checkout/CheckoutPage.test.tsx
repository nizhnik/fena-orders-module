import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import { setSession } from '../../api/session-store';
import { customerFixture } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { readBasket, writeBasket } from '../shop/basket-store';
import { CheckoutPage } from './CheckoutPage';

const lineOf = (totalMinor: number) => ({
  productId: 'p1', productName: 'Desk lamp', category: 'furniture', unitPriceMinor: 1999, quantity: 2,
  subtotalMinor: 3998, discountMinor: 0, netMinor: 3998, vatMinor: 920, totalMinor,
});
const quoteOf = (totalMinor: number, extra: object = {}) => ({
  currency: 'EUR', vatRateBp: 2300, couponCode: null, couponBp: null, lines: [lineOf(totalMinor)],
  subtotalMinor: 3998, discountMinor: 0, netMinor: 3998, vatMinor: 920, totalMinor, ...extra,
});
const order = {
  id: 'o1', reference: 'FEN-1', createdAt: '2026-12-07T10:00:00.000Z', currency: 'EUR', totalMinor: 4918,
  orderStatus: 'pending', paymentStatus: 'awaiting', deliveryCountry: 'IE', vatRateBp: 2300,
  couponCode: null, couponBp: null, lines: [lineOf(4918)], subtotalMinor: 3998, discountMinor: 0, netMinor: 3998,
  vatMinor: 920, expiresAt: '2026-12-07T10:10:00.000Z', paidAt: null, cancelledAt: null,
  paymentAttempts: [], refunds: [], notifications: [], events: [], allowedActions: [],
};
const failure = (code: string, status: number, details?: object) =>
  new Response(JSON.stringify({ error: { code, message: 'x', details } }), { status });
const ok = (body: unknown) => new Response(JSON.stringify(body));

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;
function stubApi(handler: Handler) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => handler(url, init));
  vi.stubGlobal('fetch', fetchMock);
  const calls = (suffix: string) => fetchMock.mock.calls.filter(([url]) => url.endsWith(suffix));
  return { calls };
}
const renderPage = () => renderWithProviders(
  <Routes>
    <Route path="/checkout" element={<CheckoutPage />} />
    <Route path="/orders/:id" element={<p>Order page</p>} />
    <Route path="/products" element={<p>Products page</p>} />
  </Routes>,
  { route: '/checkout' },
);
const bodyOf = (call?: unknown[]) => JSON.parse(String((call?.[1] as RequestInit).body)) as Record<string, unknown>;
const keyOf = (call?: unknown[]) => new Headers((call?.[1] as RequestInit).headers).get('idempotency-key');

beforeEach(() => {
  setSession('tok', { ...customerFixture, coupons: [{ code: 'SAVE10', expired: false, discountBp: 1000, category: null, available: true }] });
  writeBasket(customerFixture.id, [{ productId: 'p1', quantity: 2 }]);
});
afterEach(() => vi.unstubAllGlobals());

describe('CheckoutPage', () => {
  it('links to products when the basket is empty', async () => {
    writeBasket(customerFixture.id, []);
    renderPage();
    expect(screen.getByText('Your basket is empty')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Browse products' }));
    expect(screen.getByText('Products page')).toBeInTheDocument();
  });

  it('sends the displayed total and an idempotency key, then clears the basket and opens the order', async () => {
    const api = stubApi((url) => (url.endsWith('/orders/quote') ? ok(quoteOf(4918)) : ok(order)));
    renderPage();
    expect(await screen.findByLabelText('Price summary')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email/)).toHaveValue('alice@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));
    expect(await screen.findByText('Order page')).toBeInTheDocument();
    const call = api.calls('/orders').at(-1);
    expect(bodyOf(call)).toMatchObject({ expectedTotalMinor: 4918, email: 'alice@example.com', lines: [{ productId: 'p1', quantity: 2 }] });
    expect(keyOf(call)).toBeTruthy();
    expect(readBasket(customerFixture.id)).toEqual([]);
  });

  it('sends one request on a double click', async () => {
    const api = stubApi((url) => (url.endsWith('/orders/quote') ? ok(quoteOf(4918)) : new Promise<Response>((resolve) => setTimeout(() => resolve(ok(order)), 50))));
    renderPage();
    const button = await screen.findByRole('button', { name: 'Place order' });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.dblClick(button);
    await screen.findByText('Order page');
    expect(api.calls('/orders')).toHaveLength(1);
  });

  it('reuses the key when retrying after a network error', async () => {
    let attempt = 0;
    const api = stubApi((url) => {
      if (url.endsWith('/orders/quote')) return ok(quoteOf(4918));
      attempt += 1;
      if (attempt === 1) throw new TypeError('offline');
      return ok(order);
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Place order' }));
    expect(await screen.findByText('We could not reach the server.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));
    await screen.findByText('Order page');
    const [first, second] = api.calls('/orders');
    expect(keyOf(first)).toBe(keyOf(second));
  });

  it('on QUOTE_CHANGED re-fetches the quote, says prices changed, keeps the form and uses a new key', async () => {
    let total = 4918;
    let creates = 0;
    const api = stubApi((url) => {
      if (url.endsWith('/orders/quote')) return ok(quoteOf(total));
      creates += 1;
      if (creates === 1) { total = 5000; return failure('QUOTE_CHANGED', 409); }
      return ok(order);
    });
    renderPage();
    await userEvent.clear(await screen.findByLabelText(/^Email/));
    await userEvent.type(screen.getByLabelText(/^Email/), 'me@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));
    expect(await screen.findByText('Prices changed — please review')).toBeInTheDocument();
    await waitFor(() => expect(api.calls('/orders/quote')).toHaveLength(2));
    expect(screen.getByLabelText(/^Email/)).toHaveValue('me@example.com');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Place order' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));
    await screen.findByText('Order page');
    const [first, second] = api.calls('/orders');
    expect(bodyOf(second).expectedTotalMinor).toBe(5000);
    expect(keyOf(first)).not.toBe(keyOf(second));
  });

  it('shows an expired coupon message under the input and drops the coupon', async () => {
    stubApi((url, init) => {
      if (!url.endsWith('/orders/quote')) return ok(order);
      return (init?.body as string).includes('couponCode') ? failure('COUPON_EXPIRED', 422) : ok(quoteOf(4918));
    });
    renderPage();
    await screen.findByLabelText('Price summary');
    await userEvent.click(screen.getByRole('button', { name: 'Have a coupon?' }));
    await userEvent.type(screen.getByLabelText('Coupon code'), 'OLD10{Enter}');
    expect(await screen.findByText(/That coupon has expired\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove coupon/ })).not.toBeInTheDocument();
    expect(await screen.findByLabelText('Price summary')).toBeInTheDocument();
  });

  it('applies a suggested coupon as a removable chip with the saving', async () => {
    const api = stubApi((url, init) => {
      if (!url.endsWith('/orders/quote')) return ok(order);
      return (init?.body as string).includes('SAVE10')
        ? ok(quoteOf(4426, { couponCode: 'SAVE10', couponBp: 1000, discountMinor: 400 })) : ok(quoteOf(4918));
    });
    renderPage();
    await screen.findByLabelText('Price summary');
    await userEvent.click(screen.getByRole('button', { name: 'Have a coupon?' }));
    await userEvent.click(screen.getByRole('button', { name: /SAVE10/ }));
    expect(await screen.findByText(/You save/)).toBeInTheDocument();
    expect(bodyOf(api.calls('/orders/quote').at(-1))).toMatchObject({ couponCode: 'SAVE10' });
    await userEvent.click(screen.getByRole('button', { name: 'Remove coupon SAVE10' }));
    await waitFor(() => expect(screen.queryByText(/You save/)).not.toBeInTheDocument());
  });

  it('names the product on OUT_OF_STOCK and removes it from the basket', async () => {
    stubApi((url) => (url.endsWith('/orders/quote') ? ok(quoteOf(4918))
      : failure('OUT_OF_STOCK', 409, { productId: 'p1', productName: 'Desk lamp' })));
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Place order' }));
    expect(await screen.findByText('Desk lamp is out of stock.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove from basket' }));
    expect(readBasket(customerFixture.id)).toEqual([]);
    expect(await screen.findByText('Your basket is empty')).toBeInTheDocument();
  });

  it('shows EMAIL_MISMATCH under the email field and disables Place order for an empty email', async () => {
    stubApi((url) => (url.endsWith('/orders/quote') ? ok(quoteOf(4918)) : failure('EMAIL_MISMATCH', 422)));
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Place order' }));
    expect(await screen.findByText(/does not match your account/)).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText(/^Email/));
    expect(screen.getByRole('button', { name: 'Place order' })).toBeDisabled();
  });

  it('places the order with the coupon and the discounted total', async () => {
    const discounted = quoteOf(4426, { couponCode: 'SAVE10', couponBp: 1000, discountMinor: 400 });
    const api = stubApi((url, init) => {
      if (!url.endsWith('/orders/quote')) return ok(order);
      return (init?.body as string).includes('SAVE10') ? ok(discounted) : ok(quoteOf(4918));
    });
    renderPage();
    await screen.findByLabelText('Price summary');
    await userEvent.click(screen.getByRole('button', { name: 'Have a coupon?' }));
    await userEvent.click(screen.getByRole('button', { name: /SAVE10/ }));
    await screen.findByText(/You save/);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Place order' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));
    await screen.findByText('Order page');
    expect(bodyOf(api.calls('/orders').at(-1))).toMatchObject({ couponCode: 'SAVE10', expectedTotalMinor: 4426 });
  });

  it('Retry on an order error resubmits with the same key; a quote error still shows', async () => {
    let attempt = 0;
    const api = stubApi((url) => {
      if (url.endsWith('/orders/quote')) return ok(quoteOf(4918));
      attempt += 1;
      return attempt === 1 ? failure('INTERNAL', 500) : ok(order);
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Place order' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await screen.findByText('Order page');
    const [first, second] = api.calls('/orders');
    expect(keyOf(first)).toBe(keyOf(second));
    expect(api.calls('/orders/quote')).toHaveLength(1);
  });

  it('shows a quote error even when an order error exists', async () => {
    let quotes = 0;
    stubApi((url) => {
      if (url.endsWith('/orders/quote')) { quotes += 1; return quotes === 1 ? ok(quoteOf(4918)) : failure('OUT_OF_STOCK', 409, { productId: 'p1', productName: 'Desk lamp' }); }
      return failure('INTERNAL', 500);
    });
    const { queryClient } = renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Place order' }));
    await screen.findByText('Something went wrong on our side.');
    await queryClient.invalidateQueries({ queryKey: ['quote'] });
    expect(await screen.findByText('Desk lamp is out of stock.')).toBeInTheDocument();
  });

  it('uses a new idempotency key after the email is edited', async () => {
    let attempt = 0;
    const api = stubApi((url) => {
      if (url.endsWith('/orders/quote')) return ok(quoteOf(4918));
      attempt += 1;
      if (attempt === 1) throw new TypeError('offline');
      return ok(order);
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Place order' }));
    await screen.findByText('We could not reach the server.');
    await userEvent.type(screen.getByLabelText(/^Email/), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));
    await screen.findByText('Order page');
    const [first, second] = api.calls('/orders');
    expect(keyOf(first)).not.toBe(keyOf(second));
  });

  it('uses a new key when the quote total changes after a network error (a different amount is a new intent)', async () => {
    let total = 4918;
    let attempt = 0;
    const api = stubApi((url) => {
      if (url.endsWith('/orders/quote')) return ok(quoteOf(total));
      attempt += 1;
      if (attempt === 1) throw new TypeError('offline');
      return ok(order);
    });
    const { queryClient } = renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Place order' }));
    await screen.findByText('We could not reach the server.');
    total = 5000;
    await queryClient.invalidateQueries({ queryKey: ['quote'] });
    await waitFor(() => expect(api.calls('/orders/quote')).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Place order' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));
    await screen.findByText('Order page');
    const [first, second] = api.calls('/orders');
    expect(bodyOf(second).expectedTotalMinor).toBe(5000);
    expect(keyOf(first)).not.toBe(keyOf(second));
  });
});
