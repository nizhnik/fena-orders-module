import { SimpleGrid } from '@mantine/core';
import { useProducts } from '../../api/products';
import { useSession } from '../../api/session';
import { EmptyState } from '../../components/EmptyState';
import { ErrorAlert } from '../../components/ErrorAlert';
import { LoadingState } from '../../components/LoadingState';
import { PageHeader } from '../../components/PageHeader';
import { showAddedToBasket } from './added-to-basket-toast';
import { ProductCard } from './ProductCard';
import { isStockLimited, maxQuantityFor } from './stock-limit';
import { useBasket } from './useBasket';

export function ProductsPage() {
  const { customer } = useSession();
  const { data, isPending, error, refetch } = useProducts();
  const basket = useBasket();

  let body;
  if (isPending) body = <LoadingState label="Loading products…" />;
  else if (error) body = <ErrorAlert error={error} onRetry={() => void refetch()} />;
  else if (data.items.length === 0) body = <EmptyState title="No products yet" description="Check back soon." />;
  else {
    body = (
      <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
        {data.items.map((product) => {
          const inBasket = basket.lines.find((line) => line.productId === product.id)?.quantity ?? 0;
          return (
            <ProductCard key={product.id} product={product} currency={customer?.orderCurrency ?? product.currency}
              limitReached={isStockLimited(product, inBasket)} onAdd={(id) => { basket.add(id, maxQuantityFor(product)); showAddedToBasket(product.name); }} />
          );
        })}
      </SimpleGrid>
    );
  }
  return (
    <>
      <PageHeader title="Products" subtitle={customer ? `Prices in ${customer.orderCurrency}` : undefined} />
      {body}
    </>
  );
}
