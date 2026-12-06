import type { Availability, Currency, ProductDto, ProductListResponse } from '@fena/contracts';
import type { Deps } from '../../shared/deps.js';
import type { ProductRow } from '../../db/types.js';
import { listProducts } from './catalog.repository.js';

function availabilityOf(product: ProductRow, priceMinor: number | null): Availability {
  if (priceMinor === null) return 'not_priced';
  if (product.in_stock > 0) return 'in_stock';
  return product.allow_selling_when_out_of_stock ? 'backorder' : 'out_of_stock';
}

export async function listCatalog(deps: Deps, customer: { orderCurrency: Currency }): Promise<ProductListResponse> {
  const products = await listProducts(deps.db);
  const items = products.map((p): ProductDto => {
    const priceMinor = customer.orderCurrency === 'GBP' ? p.price_gbp_minor : p.price_eur_minor;
    return {
      id: p.id,
      name: p.name,
      shortDescription: p.short_description,
      category: p.category,
      currency: customer.orderCurrency,
      priceMinor,
      inStock: p.in_stock,
      availability: availabilityOf(p, priceMinor),
    };
  });
  return { items };
}
