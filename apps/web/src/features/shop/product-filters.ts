import type { ProductDto } from '@fena/contracts';

/** `other` is products without a category (e.g. the gift card). */
export type CategoryFilter = 'all' | 'furniture' | 'electronics' | 'other';

export type ProductFilters = { search: string; category: CategoryFilter; availableOnly: boolean };

export const NO_FILTERS: ProductFilters = { search: '', category: 'all', availableOnly: false };

const matchesCategory = (product: ProductDto, category: CategoryFilter): boolean =>
  category === 'all' || (category === 'other' ? product.category === null : product.category === category);

/** Can be added to the basket right now (in stock, or sold on backorder). */
const isAvailable = (product: ProductDto): boolean =>
  product.availability === 'in_stock' || product.availability === 'backorder';

/** Client-side catalogue filtering: the catalogue is one short, unpaged list. */
export function filterProducts(products: ProductDto[], filters: ProductFilters): ProductDto[] {
  const words = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return products.filter((product) => {
    const text = `${product.name} ${product.shortDescription}`.toLowerCase();
    return words.every((word) => text.includes(word))
      && matchesCategory(product, filters.category)
      && (!filters.availableOnly || isAvailable(product));
  });
}
