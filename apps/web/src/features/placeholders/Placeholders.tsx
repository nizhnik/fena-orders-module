import { useParams } from 'react-router-dom';
import { PageHeader } from '../../components/PageHeader';

/** Temporary pages; replaced by the shop, checkout and orders features (tasks 16-18). */
const placeholder = (title: string) => function Placeholder() {
  return <PageHeader title={title} subtitle="Coming soon." />;
};

export const HomePage = placeholder('Welcome');
export const ProductsPage = placeholder('Products');
export const CheckoutPage = placeholder('Checkout');
export const OrdersPage = placeholder('Orders');

export function OrderDetailPage() {
  const { id } = useParams();
  return <PageHeader title="Order" subtitle={id} />;
}
