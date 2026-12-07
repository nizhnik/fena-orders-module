import type { QuoteRequest } from '@fena/contracts';
import { useEffect, useState } from 'react';
import { useQuote } from '../../api/orders';
import { useSession } from '../../api/session';
import { useIdempotencyKey } from '../../api/use-idempotency-key';
import { useBasket } from '../shop/useBasket';
import { isCouponError } from './checkout-errors';
import { useCoupon } from './useCoupon';
import { usePlaceOrder } from './usePlaceOrder';

export function useCheckout() {
  const { customer } = useSession();
  const basket = useBasket();
  const { key, reset: resetKey } = useIdempotencyKey();
  const [email, setEmail] = useState(customer?.email ?? '');
  const [priceChanged, setPriceChanged] = useState(false);
  const coupon = useCoupon();

  const request: QuoteRequest | null = basket.lines.length > 0
    ? { lines: basket.lines, ...(coupon.code ? { couponCode: coupon.code } : {}) }
    : null;
  const quote = useQuote(request);
  const { code: couponCode, drop: dropCoupon } = coupon;
  useEffect(() => {
    if (couponCode && !quote.isFetching && isCouponError(quote.error)) dropCoupon(quote.error);
  }, [quote.error, quote.isFetching, couponCode, dropCoupon]);

  const order = usePlaceOrder({
    request, quote: quote.data, email, idempotencyKey: key, resetKey, onSuccess: basket.clear,
    onCouponError: coupon.drop, onPriceChanged: setPriceChanged,
  });

  // A new intent (basket or coupon changed) gets a fresh key and a clean slate.
  const signature = JSON.stringify({ request, email });
  const { reset: resetOrder } = order;
  useEffect(() => {
    resetKey();
    resetOrder();
    setPriceChanged(false);
  }, [signature, resetKey, resetOrder]);

  // The displayed total is part of the intent too: agreeing to a different amount (re-quote after a
  // network error) needs a new key. Messages (e.g. "Prices changed") stay, so this only renews the key.
  const displayedTotalMinor = quote.data?.totalMinor;
  useEffect(() => resetKey(), [displayedTotalMinor, resetKey]);

  const quoteError = quote.error && !isCouponError(quote.error) ? quote.error : null;
  const canPlace = Boolean(quote.data) && !quote.isFetching && !quoteError && !order.isPlacing && email.trim() !== '';

  return {
    customer, basket, quote, email, setEmail, coupon, priceChanged, quoteError, orderError: order.error,
    emailError: order.emailError, canPlace, isPlacing: order.isPlacing, placeOrder: order.placeOrder,
    refetchQuote: () => void quote.refetch(),
  };
}
