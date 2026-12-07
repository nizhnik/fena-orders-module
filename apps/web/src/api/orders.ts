import {
  OrderDetailDto, OrderListResponse, QuoteDto,
  type CreateOrderRequest, type OrderListQuery, type PaymentOutcome, type QuoteRequest,
} from '@fena/contracts';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import { orderPollInterval } from './order-polling';
import { queryKeys } from './query-keys';

type Keyed<T> = T & { idempotencyKey: string };

function toQueryString(filters: Partial<OrderListQuery>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value !== undefined) params.set(name, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** `keepPrevious` keeps showing the last quote (isPlaceholderData) while a changed request loads. */
export function useQuote(request: QuoteRequest | null, { keepPrevious = false } = {}) {
  return useQuery({
    queryKey: queryKeys.quote(request),
    queryFn: () => apiRequest('/orders/quote', { method: 'POST', body: request, schema: QuoteDto }),
    enabled: request !== null,
    placeholderData: keepPrevious ? keepPreviousData : undefined,
  });
}

export function useOrdersInfinite(filters: Omit<Partial<OrderListQuery>, 'cursor'> = {}) {
  return useInfiniteQuery({
    queryKey: queryKeys.orderList(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      apiRequest(`/orders${toQueryString({ ...filters, cursor: pageParam })}`, { schema: OrderListResponse }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useOrder(id: string) {
  return useQuery({
    queryKey: queryKeys.order(id),
    queryFn: () => apiRequest(`/orders/${id}`, { schema: OrderDetailDto }),
    refetchInterval: (query) => orderPollInterval(query.state.data),
  });
}

function useOrderMutation<V>(run: (variables: V) => Promise<OrderDetailDto>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (order) => storeOrder(queryClient, order),
  });
}

function storeOrder(queryClient: QueryClient, order: OrderDetailDto): void {
  queryClient.setQueryData(queryKeys.order(order.id), order);
  void queryClient.invalidateQueries({ queryKey: queryKeys.orders });
}

const post = (path: string, idempotencyKey: string, body?: unknown) =>
  apiRequest(path, { method: 'POST', body, idempotencyKey, schema: OrderDetailDto });

export const useCreateOrder = () =>
  useOrderMutation(({ idempotencyKey, ...body }: Keyed<CreateOrderRequest>) => post('/orders', idempotencyKey, body));

export const useAttemptPayment = (orderId: string) =>
  useOrderMutation(({ idempotencyKey, outcome }: Keyed<{ outcome: PaymentOutcome }>) =>
    post(`/orders/${orderId}/payment-attempts`, idempotencyKey, { outcome }));

export const useCancelOrder = (orderId: string) =>
  useOrderMutation(({ idempotencyKey }: Keyed<object>) => post(`/orders/${orderId}/cancel`, idempotencyKey));

export const useRequestRefund = (orderId: string) =>
  useOrderMutation(({ idempotencyKey }: Keyed<object>) => post(`/orders/${orderId}/refunds`, idempotencyKey));

export const useResendNotification = (orderId: string) =>
  useOrderMutation(({ idempotencyKey, notificationId }: Keyed<{ notificationId: string }>) =>
    post(`/orders/${orderId}/notifications/${notificationId}/resend`, idempotencyKey));
