import { Button, Drawer, Divider, Stack } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { ADDED_TOAST_ID } from './added-to-basket-toast';
import { BasketLineRow } from './BasketLineRow';
import { BasketSummary } from './BasketSummary';
import { isStockLimited, maxQuantityFor } from './stock-limit';
import { useBasketPricing } from './useBasketPricing';

export { QUOTE_DEBOUNCE_MS } from './useBasketPricing';

type BasketDrawerProps = { opened: boolean; onClose: () => void };

export function BasketDrawer({ opened, onClose }: BasketDrawerProps) {
  const navigate = useNavigate();
  const isMobile = useMediaQuery('(max-width: 48em)');
  const { basket, quote, updating, canCheckout, currency, lineTotal, isRepricing, productOf, nameOf, isUnavailable } = useBasketPricing(opened);

  // The basket is now on screen, so the "Added to basket" toast has done its job.
  useEffect(() => { if (opened) notifications.hide(ADDED_TOAST_ID); }, [opened]);

  const checkout = () => {
    onClose();
    navigate('/checkout');
  };

  return (
    <Drawer opened={opened} onClose={onClose} position="right" title="Your basket" size={isMobile ? '100%' : 'md'}>
      {basket.count === 0 ? (
        <EmptyState title="Your basket is empty" description="Add something from the products page." action={{ label: 'Browse products', onClick: onClose }} />
      ) : (
        <Stack gap="md">
          <Stack gap={0}>
            {basket.lines.map((line) => {
              const product = productOf(line.productId);
              return (
                <BasketLineRow key={line.productId} line={line} name={nameOf(line.productId)} unavailable={isUnavailable(line.productId)}
                  currency={currency} unitPriceMinor={product?.priceMinor ?? null} totalMinor={lineTotal(line.productId)} updating={isRepricing(line)}
                  max={maxQuantityFor(product)} stockLimited={isStockLimited(product, line.quantity)}
                  onQuantity={basket.setQuantity} onRemove={basket.remove} />
              );
            })}
          </Stack>
          <Divider />
          <BasketSummary quote={quote.data} error={quote.error} updating={updating} onRetry={() => void quote.refetch()} />
          <Stack gap="xs">
            <Button size="md" disabled={!canCheckout} onClick={checkout}>Checkout</Button>
            <Button variant="subtle" color="gray" onClick={onClose}>Continue shopping</Button>
          </Stack>
        </Stack>
      )}
    </Drawer>
  );
}
