import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import {
  CheckoutPage, HomePage, OrderDetailPage, OrdersPage, ProductsPage,
} from '../features/placeholders/Placeholders';
import { AppLayout } from './AppLayout';

export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/products', element: <ProductsPage /> },
      { path: '/checkout', element: <CheckoutPage /> },
      { path: '/orders', element: <OrdersPage /> },
      { path: '/orders/:id', element: <OrderDetailPage /> },
    ],
  },
];

export const createAppRouter = () => createBrowserRouter(routes);
