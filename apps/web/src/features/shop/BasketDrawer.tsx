import type { QuoteRequest } from '@fena/contracts';
import { Button, Drawer, Divider, Skeleton, Stack } from '@mantine/core';
import { useDebouncedValue, useMediaQuery } from '@mantine/hooks';
import { useNavigate } from 'react-router-dom';
import { useProducts } from '../../api/products';
import { useQuote } from '../../api/orders';
import { EmptyState } from '../../components/EmptyState';
import { ErrorAlert } from '../../components/ErrorAlert';
import { PriceSummary } from '../../components/PriceSummary';
import { BasketLineRow } from './BasketLineRow';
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
  const quote = useQuote(request);

  const settled = debouncedLines === basket.lines;
  const nameOf = (productId: string) =>
    quote.data?.lines.find((line) => line.productId === productId)?.productName
    ?? products.data?.items.find((item) => item.id === productId)?.name
    ?? 'Product';
  const canCheckout = basket.count > 0 && settled && quote.isSuccess;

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
          {basket.lines.map((line) => (
            <BasketLineRow key={line.productId} line={line} name={nameOf(line.productId)} onQuantity={basket.setQuantity} onRemove={basket.remove} />
          ))}
          <Divider />
          {quote.error && settled ? <ErrorAlert error={quote.error} onRetry={() => void quote.refetch()} />
            : quote.data && settled ? <PriceSummary totals={quote.data} currency={quote.data.currency} vatRateBp={quote.data.vatRateBp} />
            : <Skeleton height={140} aria-label="Updating prices" />}
          <Button disabled={!canCheckout} onClick={checkout}>Checkout</Button>
        </Stack>
      )}
    </Drawer>
  );
}
