import { Grid } from '@mantine/core';
import { EmptyState } from '../../components/EmptyState';
import { LoadingState } from '../../components/LoadingState';
import { OrderLinesTable } from '../../components/OrderLinesTable';
import { PageHeader } from '../../components/PageHeader';
import { CheckoutSummary } from './CheckoutSummary';
import { ProblemAlert } from './ProblemAlert';
import { useCheckout } from './useCheckout';

export function CheckoutPage() {
  const checkout = useCheckout();
  const { quote, quoteError } = checkout;

  return (
    <>
      <PageHeader title="Checkout" subtitle={checkout.basket.count > 0 ? 'Review your basket and place your order.' : undefined} />
      {checkout.basket.count === 0 ? (
        <EmptyState title="Your basket is empty" description="Add something from the products page." action={{ label: 'Browse products', to: '/products' }} />
      ) : (
        <Grid gap="lg">
          <Grid.Col span={{ base: 12, md: 7 }}>
            {quote.data && <OrderLinesTable lines={quote.data.lines} currency={quote.data.currency} />}
            {!quote.data && !quoteError && <LoadingState label="Updating prices" />}
            {quoteError && <ProblemAlert error={quoteError} onRetry={checkout.refetchQuote} onRemoveProduct={checkout.basket.remove} />}
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 5 }}>
            <CheckoutSummary checkout={checkout} />
          </Grid.Col>
        </Grid>
      )}
    </>
  );
}
