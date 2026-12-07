import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { setSession } from '../api/session-store';
import { customerFixture } from '../test/fixtures';
import { routes } from './router';

function renderAt(path: string) {
  return render(
    <MantineProvider env="test">
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
      </QueryClientProvider>
    </MantineProvider>,
  );
}

describe('router', () => {
  it('redirects guarded routes to the email gate when signed out', () => {
    renderAt('/orders');
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
  });

  it('redirects / to /products when signed in', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ items: [] }), { status: 200 })));
    setSession('tok', customerFixture);
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Products' })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  describe('signed in', () => {
    beforeEach(() => setSession('tok', customerFixture));

    it.each([
      ['/checkout', 'Checkout'],
      ['/orders', 'Orders'],
    ])('renders %s inside the layout', (path, heading) => {
      renderAt(path);
      expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Fena Shop' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /basket/i })).toBeInTheDocument();
    });

    it('account menu offers Orders and Basket, named as in the header', async () => {
      renderAt('/orders');
      await userEvent.click(screen.getByRole('button', { name: 'Account menu' }));
      expect(await screen.findByRole('menuitem', { name: 'Orders' })).toHaveAttribute('href', '/orders');
      expect(screen.getByRole('menuitem', { name: 'Basket' })).toBeInTheDocument();
    });

    it('signs out from the account menu back to the email gate', async () => {
      renderAt('/orders');
      await userEvent.click(screen.getByRole('button', { name: 'Account menu' }));
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
      expect(await screen.findByLabelText(/email/i)).toBeInTheDocument();
      expect(sessionStorage.getItem('fena.session.token')).toBeNull();
    });
  });
});
