import type { CustomerDto, ProductDto } from '@fena/contracts';

export const customerFixture: CustomerDto = {
  id: 'c1',
  name: 'Alice',
  email: 'alice@example.com',
  deliveryCountry: 'IE',
  orderCurrency: 'EUR',
  vatRateBp: 2300,
  coupons: [],
};

export const productFixture: ProductDto = {
  id: 'p1',
  name: 'Desk lamp',
  shortDescription: 'A bright lamp',
  category: 'furniture',
  currency: 'EUR',
  priceMinor: 1999,
  inStock: 5,
  availability: 'in_stock',
};
