import { Button, Center } from '@mantine/core';
import { EmptyState } from '../../components/EmptyState';
import { ErrorAlert } from '../../components/ErrorAlert';
import { LoadingState } from '../../components/LoadingState';
import { PageHeader } from '../../components/PageHeader';
import { OrdersFilters } from './OrdersFilters';
import { OrdersList } from './OrdersList';
import { useOrdersList } from './useOrdersList';

export function OrdersPage() {
  const list = useOrdersList();
  const filtered = Boolean(list.filters.orderStatus || list.filters.paymentStatus);

  return (
    <>
      <PageHeader title="Orders" />
      <OrdersFilters values={list.filters} onChange={list.setFilter} />
      {list.isLoading && <LoadingState label="Loading orders" />}
      {list.error && !list.isLoading && <ErrorAlert error={list.error} onRetry={() => void list.refetch()} />}
      {!list.isLoading && !list.error && list.items.length === 0 && (
        <EmptyState
          title={filtered ? 'No orders match these filters' : 'No orders yet'}
          description={filtered ? 'Clear a filter to see more.' : 'Place your first order from the products page.'}
          action={{ label: 'Browse products', to: '/products' }}
        />
      )}
      {list.items.length > 0 && <OrdersList orders={list.items} />}
      {list.hasMore && (
        <Center mt="md">
          <Button variant="default" loading={list.isLoadingMore} onClick={() => void list.loadMore()}>Load more</Button>
        </Center>
      )}
    </>
  );
}
