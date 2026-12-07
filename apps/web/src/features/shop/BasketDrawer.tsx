import type { QuoteRequest } from '@fena/contracts';
import { Button, Drawer, Divider, Stack } from '@mantine/core';
import { useDebouncedValue, useMediaQuery } from '@mantine/hooks';
import { useNavigate } from 'react-router-dom';
import { useProducts } from '../../api/products';
import { useQuote } from '../../api/orders';
import { EmptyState } from '../../components/EmptyState';
import { BasketLineRow } from './BasketLineRow';
import { BasketSummary } from './BasketSummary';
import { lineLabels } from './line-labels';
import { isStockLimited, maxQuantityFor } from './stock-limit';
import { useBasket } from './useBasket';

export const QUOTE_DEBOUNCE_MS = 300;

type BasketDrawerProps = { opened: boolean; onClose: () => void };

export function BasketDrawer({ opened, onClose }: BasketDrawerProps) {
  const basket = useBasket();
  const navigate = useNavigate();
  const isMobile = useMediaQuery('(max-width: 48em)');
  const products = useProducts(opened);
  const [debouncedLines] = useDebouncedValue(basket.lines, QUOTE_DEBOUNCE_MS);
  const request: QuoteRequest | null = opened && debouncedLines.length > 0 ? { lines: debouncedLines } : null;
  const quote = useQuote(request, { keepPrevious: true });

  const settled = debouncedLines === basket.lines;
  const updating = !settled || quote.isFetching;
  const { productOf, nameOf, isUnavailable } = lineLabels(products.data?.items, quote.data);
  const canCheckout = basket.count > 0 && !updating && quote.isSuccess && !quote.isPlaceholderData;

  const checkout = () => {
    onClose();
    navigate('/checkout');
  };

  return (
    <Drawer opened={opened} onClose={onClose} position="right" title="Your basket" size={isMobile ? '100%' : 'md'}>
      {basket.count === 0 ? (
        <EmptyState title="Your basket is empty" description="Add something from the products page." action={{ label: 'Browse products', onClick: onClose }} />
      ) : (
        <Stack>
          {basket.lines.map((line) => {
            const product = productOf(line.productId);
            return (
              <BasketLineRow key={line.productId} line={line} name={nameOf(line.productId)} unavailable={isUnavailable(line.productId)}
                max={maxQuantityFor(product)} stockLimited={isStockLimited(product, line.quantity)}
                onQuantity={basket.setQuantity} onRemove={basket.remove} />
            );
          })}
          <Divider />
          <BasketSummary quote={quote.data} error={quote.error} updating={updating} onRetry={() => void quote.refetch()} />
          <Button disabled={!canCheckout} onClick={checkout}>Checkout</Button>
        </Stack>
      )}
    </Drawer>
  );
}
