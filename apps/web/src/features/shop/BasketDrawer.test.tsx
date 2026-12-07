import { act, screen, within } from '@testing-library/react';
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
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) =>
    url.endsWith('/products') && !init?.body ? new Response(JSON.stringify({ items: [productFixture] })) : quoteResponse.clone());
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

  it('marks unavailable lines, and removing them recovers the quote', async () => {
    const lamp2 = { ...productFixture, id: 'p2', name: 'Chair', priceMinor: null, availability: 'not_priced' as const };
    writeBasket(customerFixture.id, [{ productId: 'p1', quantity: 2 }, { productId: 'p2', quantity: 1 }]);
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/products')) return new Response(JSON.stringify({ items: [productFixture, lamp2] }));
      const body = JSON.parse(String(init?.body)) as { lines: { productId: string }[] };
      return body.lines.some((line) => line.productId === 'p2')
        ? new Response(JSON.stringify({ error: { code: 'PRODUCT_NOT_PRICED_IN_CURRENCY', message: 'x', details: { productName: 'Chair' } } }), { status: 422 })
        : new Response(JSON.stringify(quote));
    }));
    renderWithProviders(<BasketDrawer opened onClose={() => undefined} />);
    expect(await screen.findByText('Chair cannot be bought in your currency.')).toBeInTheDocument();
    expect(screen.getAllByText('Unavailable')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Checkout' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Remove Chair' }));
    expect(await screen.findByLabelText('Price summary')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Checkout' })).toBeEnabled();
  });

  it('labels lines missing from the catalogue distinguishably', async () => {
    writeBasket(customerFixture.id, [{ productId: 'gone-1', quantity: 1 }, { productId: 'gone-2', quantity: 1 }]);
    stubApi(new Response(JSON.stringify({ error: { code: 'PRODUCT_NOT_FOUND', message: 'x' } }), { status: 404 }));
    renderWithProviders(<BasketDrawer opened onClose={() => undefined} />);
    expect(await screen.findByText('Unavailable product (gone-1)')).toBeInTheDocument();
    expect(screen.getByText('Unavailable product (gone-2)')).toBeInTheDocument();
    expect(screen.getAllByText('Unavailable')).toHaveLength(2);
  });

  it('sends one quote request with the final quantity after rapid changes', async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = stubApi(new Response(JSON.stringify(quote)));
      renderWithProviders(<BasketDrawer opened onClose={() => undefined} />);
      await act(async () => { await vi.advanceTimersByTimeAsync(400); });
      const quoteCalls = () => fetchMock.mock.calls.filter(([url]) => url.endsWith('/orders/quote'));
      const before = quoteCalls().length;
      for (const quantity of [3, 4, 5]) {
        act(() => writeBasket(customerFixture.id, [{ productId: 'p1', quantity }]));
        await act(async () => { await vi.advanceTimersByTimeAsync(100); });
      }
      expect(quoteCalls()).toHaveLength(before);
      await act(async () => { await vi.advanceTimersByTimeAsync(400); });
      const calls = quoteCalls();
      expect(calls).toHaveLength(before + 1);
      const init = calls.at(-1)?.[1];
      expect(JSON.parse(String(init?.body))).toEqual({ lines: [{ productId: 'p1', quantity: 5 }] });
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the previous prices on screen (dimmed) while a changed basket is priced', async () => {
    let release: () => void = () => undefined;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    const updated = { ...quote, totalMinor: 7377, lines: [{ ...quote.lines[0], quantity: 3 }] };
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/products')) return new Response(JSON.stringify({ items: [productFixture] }));
      const body = JSON.parse(String(init?.body)) as { lines: { quantity: number }[] };
      if (body.lines[0]?.quantity === 3) { await pending; return new Response(JSON.stringify(updated)); }
      return new Response(JSON.stringify(quote));
    }));
    renderWithProviders(<BasketDrawer opened onClose={() => undefined} />);
    const summary = () => within(screen.getByLabelText('Price summary'));
    await screen.findByLabelText('Price summary');
    expect(summary().getByText(/49\.18/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Increase quantity of Desk lamp' }));
    expect(screen.queryByLabelText('Updating prices')).not.toBeInTheDocument();
    expect(summary().getByText(/49\.18/)).toBeInTheDocument();
    expect(screen.getByLabelText('Price summary').parentElement).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Checkout' })).toBeDisabled();

    release();
    await vi.waitFor(() => expect(summary().getByText(/73\.77/)).toBeInTheDocument());
    expect(screen.queryByLabelText('Updating prices')).not.toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Checkout' })).toBeEnabled());
  });

  it('dims only the line being re-priced; unchanged lines keep their total at full strength', async () => {
    writeBasket(customerFixture.id, [{ productId: 'p1', quantity: 2 }, { productId: 'p2', quantity: 1 }]);
    const pen = { ...productFixture, id: 'p2', name: 'Fountain pen', priceMinor: 1000 };
    const penLine = { ...quote.lines[0]!, productId: 'p2', productName: 'Fountain pen', unitPriceMinor: 1000, quantity: 1,
      subtotalMinor: 1000, netMinor: 1000, vatMinor: 230, totalMinor: 1230 };
    const both = { ...quote, lines: [quote.lines[0]!, penLine] };
    let release: () => void = () => undefined;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/products')) return new Response(JSON.stringify({ items: [productFixture, pen] }));
      const body = JSON.parse(String(init?.body)) as { lines: { quantity: number }[] };
      if (body.lines[0]?.quantity === 3) {
        await pending;
        return new Response(JSON.stringify({ ...both, lines: [{ ...quote.lines[0]!, quantity: 3, totalMinor: 7377 }, penLine] }));
      }
      return new Response(JSON.stringify(both));
    }));
    renderWithProviders(<BasketDrawer opened onClose={() => undefined} />);
    await screen.findByLabelText('Price summary');
    // The line total is the <p> wrapping the amount (the "each" price and the summary are elsewhere).
    const lineTotal = (text: RegExp) => screen.getAllByText(text)
      .map((el) => el.closest('p')).find((p) => p !== null && !/each/.test(p.textContent ?? '') && !p.closest('[aria-label="Price summary"]'))!;

    await userEvent.click(screen.getByRole('button', { name: 'Increase quantity of Desk lamp' }));
    expect(lineTotal(/49\.18/)).toHaveStyle({ opacity: '0.55' });
    expect(lineTotal(/12\.30/)).toHaveStyle({ opacity: '1' });

    release();
    await vi.waitFor(() => expect(lineTotal(/73\.77/)).toHaveStyle({ opacity: '1' }));
  });

  it('stops at the stock level and says how many are left', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.endsWith('/products')
        ? new Response(JSON.stringify({ items: [{ ...productFixture, inStock: 2 }] }))
        : new Response(JSON.stringify(quote))));
    renderWithProviders(<BasketDrawer opened onClose={() => undefined} />);
    expect(await screen.findByText('Only 2 left')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Increase quantity of Desk lamp' })).toBeDisabled();
  });

  it('shows unit price, line total and an always-visible remove button on every line', async () => {
    stubApi(new Response(JSON.stringify(quote)));
    renderWithProviders(<BasketDrawer opened onClose={() => undefined} />);
    await screen.findByLabelText('Price summary');
    const unitPrice = (_: string, el: Element | null) => el?.tagName === 'P' && /19\.99\s*each/.test(el.textContent ?? '');
    expect(await screen.findByText(unitPrice)).toBeInTheDocument();
    expect(screen.getAllByText(/49\.18/)).toHaveLength(2); // line total + basket total
    expect(screen.getByRole('button', { name: 'Remove Desk lamp' })).toBeVisible();
  });
});
