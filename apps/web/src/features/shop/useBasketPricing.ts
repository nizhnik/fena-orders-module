import type { QuoteRequest } from '@fena/contracts';
import { useDebouncedValue } from '@mantine/hooks';
import { useProducts } from '../../api/products';
import { useQuote } from '../../api/orders';
import { useSession } from '../../api/session';
import { lineLabels } from './line-labels';
import type { BasketLine } from './basket-store';
import { useBasket } from './useBasket';

export const QUOTE_DEBOUNCE_MS = 300;

/** Basket lines plus their live (debounced) server quote; the previous quote stays on screen while re-pricing. */
export function useBasketPricing(opened: boolean) {
  const basket = useBasket();
  const { customer } = useSession();
  const products = useProducts(opened);
  const [debouncedLines] = useDebouncedValue(basket.lines, QUOTE_DEBOUNCE_MS);
  const request: QuoteRequest | null = opened && debouncedLines.length > 0 ? { lines: debouncedLines } : null;
  const quote = useQuote(request, { keepPrevious: true });

  const updating = debouncedLines !== basket.lines || quote.isFetching;
  return {
    basket,
    quote,
    updating,
    canCheckout: basket.count > 0 && !updating && quote.isSuccess && !quote.isPlaceholderData,
    currency: quote.data?.currency ?? customer?.orderCurrency ?? 'GBP',
    lineTotal: (productId: string) => quote.data?.lines.find((line) => line.productId === productId)?.totalMinor ?? null,
    /** The shown total is stale only for a line whose quantity differs from the quote on screen. */
    isRepricing: (line: BasketLine) => updating
      && quote.data?.lines.find((quoted) => quoted.productId === line.productId)?.quantity !== line.quantity,
    ...lineLabels(products.data?.items, quote.data),
  };
}
