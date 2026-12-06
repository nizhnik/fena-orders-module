import { DevSettingsDto, OrderDetailDto, type UpdateDevSettingsRequest } from '@fena/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import { queryKeys } from './query-keys';

/** Dev tools exist only in development; any failure (e.g. 404 elsewhere) means "not available". */
export function useDevSettings(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.devSettings,
    queryFn: () => apiRequest('/dev/settings', { schema: DevSettingsDto }),
    enabled,
    retry: false,
    staleTime: Infinity,
  });
}

export function useUpdateDevSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateDevSettingsRequest) =>
      apiRequest('/dev/settings', { method: 'PUT', body, schema: DevSettingsDto }),
    onSuccess: (settings) => queryClient.setQueryData(queryKeys.devSettings, settings),
  });
}

export type DevOrderTool = 'expire' | 'late-approval';

export function useDevOrderTool(orderId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tool: DevOrderTool) =>
      apiRequest(`/dev/orders/${orderId}/${tool}`, { method: 'POST', schema: OrderDetailDto }),
    onSettled: async () => {
      if (!orderId) return;
      await queryClient.invalidateQueries({ queryKey: queryKeys.order(orderId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.orders });
    },
  });
}
