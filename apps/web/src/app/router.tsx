import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { OrderDetailPage, OrdersPage } from '../features/placeholders/Placeholders';
import { CheckoutPage } from '../features/checkout/CheckoutPage';
import { ProductsPage } from '../features/shop/ProductsPage';
import { AppLayout } from './AppLayout';
import { HomeRoute, RequireSession } from './RouteGuards';

export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      { path: '/', element: <HomeRoute /> },
      {
        element: <RequireSession />,
        children: [
          { path: '/products', element: <ProductsPage /> },
          { path: '/checkout', element: <CheckoutPage /> },
          { path: '/orders', element: <OrdersPage /> },
          { path: '/orders/:id', element: <OrderDetailPage /> },
        ],
      },
    ],
  },
];

export const createAppRouter = () => createBrowserRouter(routes);
