import type { OrderListQuery } from '@fena/contracts';

export const queryKeys = {
  products: ['products'] as const,
  orders: ['orders'] as const,
  orderList: (filters: Partial<OrderListQuery>) => ['orders', 'list', filters] as const,
  order: (id: string) => ['orders', 'detail', id] as const,
  devSettings: ['dev', 'settings'] as const,
  quotes: ['quote'] as const,
  quote: (request: unknown) => ['quote', request] as const,
};
