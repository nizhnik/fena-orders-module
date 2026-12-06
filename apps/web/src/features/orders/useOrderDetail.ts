import { useCallback } from 'react';
import { ApiError } from '../../api/client';
import { useOrder } from '../../api/orders';

export function useOrderDetail(id: string) {
  const { data, error, isPending, refetch: refetchQuery } = useOrder(id);
  const refetch = useCallback(() => refetchQuery(), [refetchQuery]);
  const notFound = error instanceof ApiError && error.code === 'ORDER_NOT_FOUND';
  return { order: data, isLoading: isPending, notFound, error: notFound ? null : error, refetch };
}
