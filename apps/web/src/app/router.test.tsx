import { render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { routes } from './router';

function renderAt(path: string) {
  return render(
    <MantineProvider>
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
      </QueryClientProvider>
    </MantineProvider>,
  );
}

describe('router', () => {
  it.each([
    ['/products', 'Products'],
    ['/checkout', 'Checkout'],
    ['/orders', 'Orders'],
    ['/orders/abc', 'Order'],
  ])('renders %s inside the layout', (path, heading) => {
    renderAt(path);
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Fena Shop' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /basket/i })).toBeInTheDocument();
  });
});
