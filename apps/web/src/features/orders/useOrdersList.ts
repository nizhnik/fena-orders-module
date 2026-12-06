import { OrderStatus, PaymentStatus } from '@fena/contracts';
import { useSearchParams } from 'react-router-dom';
import { useOrdersInfinite } from '../../api/orders';

export type OrderFilterName = 'orderStatus' | 'paymentStatus';

/** Filters live in the URL search params; the list pages through `nextCursor`. */
export function useOrdersList() {
  const [params, setParams] = useSearchParams();
  const orderStatus = OrderStatus.safeParse(params.get('orderStatus')).data;
  const paymentStatus = PaymentStatus.safeParse(params.get('paymentStatus')).data;
  const query = useOrdersInfinite({ orderStatus, paymentStatus });

  const setFilter = (name: OrderFilterName, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  };

  return {
    filters: { orderStatus, paymentStatus },
    setFilter,
    items: query.data?.pages.flatMap((page) => page.items) ?? [],
    isLoading: query.isPending,
    error: query.error,
    refetch: query.refetch,
    hasMore: query.hasNextPage,
    loadMore: query.fetchNextPage,
    isLoadingMore: query.isFetchingNextPage,
  };
}
