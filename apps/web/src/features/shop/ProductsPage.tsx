import type { Currency, ProductDto } from '@fena/contracts';
import { SimpleGrid } from '@mantine/core';
import { useState } from 'react';
import { useProducts } from '../../api/products';
import { useSession } from '../../api/session';
import { EmptyState } from '../../components/EmptyState';
import { ErrorAlert } from '../../components/ErrorAlert';
import { LoadingState } from '../../components/LoadingState';
import { PageHeader } from '../../components/PageHeader';
import { showAddedToBasket } from './added-to-basket-toast';
import { ProductCard } from './ProductCard';
import { filterProducts, NO_FILTERS, type ProductFilters } from './product-filters';
import { ProductFiltersBar } from './ProductFiltersBar';
import { isStockLimited, maxQuantityFor } from './stock-limit';
import { useBasket } from './useBasket';

function ProductGrid({ products, currency }: { products: ProductDto[]; currency: Currency | undefined }) {
  const basket = useBasket();
  const add = (product: ProductDto) => {
    basket.add(product.id, maxQuantityFor(product));
    showAddedToBasket(product.name);
  };
  return (
    <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
      {products.map((product) => {
        const inBasket = basket.lines.find((line) => line.productId === product.id)?.quantity ?? 0;
        return (
          <ProductCard key={product.id} product={product} currency={currency ?? product.currency}
            limitReached={isStockLimited(product, inBasket)} onAdd={() => add(product)} />
        );
      })}
    </SimpleGrid>
  );
}

export function ProductsPage() {
  const { customer } = useSession();
  const { data, isPending, error, refetch } = useProducts();
  const [filters, setFilters] = useState<ProductFilters>(NO_FILTERS);
  const visible = data ? filterProducts(data.items, filters) : [];

  let body;
  if (isPending) body = <LoadingState label="Loading products…" />;
  else if (error) body = <ErrorAlert error={error} onRetry={() => void refetch()} />;
  else if (data.items.length === 0) body = <EmptyState title="No products yet" description="Check back soon." />;
  else if (visible.length === 0) {
    body = <EmptyState title="No products match" description="Try another search or category."
      action={{ label: 'Clear filters', onClick: () => setFilters(NO_FILTERS) }} />;
  } else body = <ProductGrid products={visible} currency={customer?.orderCurrency} />;

  return (
    <>
      <PageHeader title="Products" subtitle={customer ? `Prices in ${customer.orderCurrency}` : undefined} />
      {data && data.items.length > 0 && <ProductFiltersBar filters={filters} onChange={setFilters} />}
      {body}
    </>
  );
}
