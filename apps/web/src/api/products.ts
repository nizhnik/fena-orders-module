import { ProductListResponse } from '@fena/contracts';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from './client';
import { queryKeys } from './query-keys';

export function useProducts(enabled = true) {
  return useQuery({
    queryKey: queryKeys.products,
    queryFn: () => apiRequest('/products', { schema: ProductListResponse }),
    enabled,
  });
}
