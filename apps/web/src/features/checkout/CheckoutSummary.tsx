import { Alert, Button, Card, Stack, TextInput } from '@mantine/core';
import { PriceSummary } from '../../components/PriceSummary';
import { inlineErrorText } from '../../lib/error-messages';
import { ProblemAlert } from './ProblemAlert';
import { CouponField } from './CouponField';
import type { useCheckout } from './useCheckout';

/** Sticky right column: totals, coupon, email and Place order. */
export function CheckoutSummary({ checkout }: { checkout: ReturnType<typeof useCheckout> }) {
  const { quote, coupon, emailError } = checkout;
  const applied = quote.data?.couponCode
    ? { code: quote.data.couponCode, savedMinor: quote.data.discountMinor, currency: quote.data.currency }
    : null;
  const suggestions = (checkout.customer?.coupons ?? []).filter((item) => item.available);
  return (
    <Card withBorder style={{ position: 'sticky', top: 'var(--mantine-spacing-md)' }}>
      <Stack>
        {checkout.priceChanged && <Alert color="yellow" role="status">Prices changed — please review</Alert>}
        {quote.data && <PriceSummary totals={quote.data} currency={quote.data.currency} vatRateBp={quote.data.vatRateBp} couponCode={quote.data.couponCode} />}
        <CouponField applied={applied} suggestions={suggestions} error={coupon.error} onApply={coupon.apply} onRemove={coupon.remove} />
        <TextInput
          label="Email" required type="email" value={checkout.email}
          onChange={(event) => checkout.setEmail(event.currentTarget.value)}
          error={emailError && inlineErrorText(emailError.code, emailError.details)}
        />
        {checkout.orderError && <ProblemAlert error={checkout.orderError} onRetry={checkout.placeOrder} onRemoveProduct={checkout.basket.remove} />}
        <Button size="md" disabled={!checkout.canPlace} loading={checkout.isPlacing} onClick={checkout.placeOrder}>Place order</Button>
      </Stack>
    </Card>
  );
}
