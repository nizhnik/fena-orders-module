import type { ProductDto } from '@fena/contracts';
import { productFixture } from '../../test/fixtures';
import { filterProducts, NO_FILTERS } from './product-filters';

const product = (id: string, name: string, extra: Partial<ProductDto> = {}): ProductDto => ({ ...productFixture, id, name, ...extra });
const catalogue = [
  product('chair', 'Oak Dining Chair', { category: 'furniture', shortDescription: 'Solid oak chair' }),
  product('kb', 'Mechanical Keyboard', { category: 'electronics', shortDescription: 'Tactile switches' }),
  product('gift', 'Fena Gift Card', { category: null, shortDescription: 'Digital gift card' }),
  product('phones', 'Headphones', { category: 'electronics', availability: 'out_of_stock' }),
  product('shelf', 'Ash Bookshelf', { category: 'furniture', availability: 'backorder' }),
];
const ids = (items: ProductDto[]) => items.map((item) => item.id);

describe('filterProducts', () => {
  it('returns everything without filters', () => {
    expect(ids(filterProducts(catalogue, NO_FILTERS))).toEqual(['chair', 'kb', 'gift', 'phones', 'shelf']);
  });

  it('searches name and description, case-insensitively, every word', () => {
    expect(ids(filterProducts(catalogue, { ...NO_FILTERS, search: '  OAK ' }))).toEqual(['chair']);
    expect(ids(filterProducts(catalogue, { ...NO_FILTERS, search: 'tactile' }))).toEqual(['kb']);
    expect(ids(filterProducts(catalogue, { ...NO_FILTERS, search: 'gift digital' }))).toEqual(['gift']);
    expect(filterProducts(catalogue, { ...NO_FILTERS, search: 'sofa' })).toEqual([]);
  });

  it('filters by category, with "other" for uncategorised products', () => {
    expect(ids(filterProducts(catalogue, { ...NO_FILTERS, category: 'electronics' }))).toEqual(['kb', 'phones']);
    expect(ids(filterProducts(catalogue, { ...NO_FILTERS, category: 'other' }))).toEqual(['gift']);
  });

  it('keeps in-stock and backorder products when available only', () => {
    expect(ids(filterProducts(catalogue, { ...NO_FILTERS, availableOnly: true }))).toEqual(['chair', 'kb', 'gift', 'shelf']);
  });

  it('combines filters', () => {
    expect(ids(filterProducts(catalogue, { search: 'h', category: 'electronics', availableOnly: true }))).toEqual(['kb']);
  });
});
