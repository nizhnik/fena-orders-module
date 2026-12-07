import type { QuoteDto, QuoteRequest } from '@fena/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { ApiError } from '../../api/client';
import { useCreateOrder } from '../../api/orders';
import { queryKeys } from '../../api/query-keys';
import { showToast } from '../../lib/toast';
import { actionToasts } from '../orders/action-toasts';
import { hasCode, isCouponError } from './checkout-errors';

type PlaceOrderInput = {
  request: QuoteRequest | null;
  quote: QuoteDto | undefined;
  email: string;
  idempotencyKey: string;
  resetKey: () => void;
  onSuccess: () => void;
  onCouponError: (error: ApiError) => void;
  onPriceChanged: (changed: boolean) => void;
};

/** One idempotency key per intent: reused on retries, renewed after QUOTE_CHANGED and success. */
export function usePlaceOrder(input: PlaceOrderInput) {
  const create = useCreateOrder();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const onError = (error: unknown) => {
    if (hasCode(error, 'QUOTE_CHANGED')) {
      input.onPriceChanged(true);
      input.resetKey();
      void queryClient.invalidateQueries({ queryKey: queryKeys.quotes });
    } else if (isCouponError(error)) {
      input.onCouponError(error);
    }
  };

  const placeOrder = () => {
    if (!input.quote || !input.request || create.isPending) return;
    input.onPriceChanged(false);
    const body = { ...input.request, email: input.email.trim(), expectedTotalMinor: input.quote.totalMinor };
    create.mutate({ ...body, idempotencyKey: input.idempotencyKey }, {
      onError,
      onSuccess: (order) => {
        input.onSuccess();
        input.resetKey();
        showToast(actionToasts.placed(order));
        navigate(`/orders/${order.id}`);
      },
    });
  };

  const handled = hasCode(create.error, 'QUOTE_CHANGED') || isCouponError(create.error) || hasCode(create.error, 'EMAIL_MISMATCH');
  return {
    placeOrder,
    isPlacing: create.isPending,
    reset: create.reset,
    error: handled ? null : create.error,
    emailError: hasCode(create.error, 'EMAIL_MISMATCH') ? create.error : null,
  };
}
