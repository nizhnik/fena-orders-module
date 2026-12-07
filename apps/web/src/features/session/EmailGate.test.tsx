import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, vi } from 'vitest';
import { customerFixture } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { EmailGate } from './EmailGate';

afterEach(() => vi.unstubAllGlobals());

const respond = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

describe('EmailGate', () => {
  it('shows the CUSTOMER_NOT_FOUND message for an unknown email', async () => {
    respond(404, { error: { code: 'CUSTOMER_NOT_FOUND', message: 'nope' } });
    renderWithProviders(<EmailGate />);
    await userEvent.type(screen.getByLabelText(/email/i), 'nobody@example.com');
    await userEvent.click(screen.getByRole('button', { name: /continue/i }));
    expect(await screen.findByText('We could not find a customer with that email.')).toBeInTheDocument();
  });

  it('stores the session on success', async () => {
    respond(200, { token: 'tok', customer: customerFixture });
    renderWithProviders(<EmailGate />);
    await userEvent.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await userEvent.click(screen.getByRole('button', { name: /continue/i }));
    await vi.waitFor(() => expect(sessionStorage.getItem('fena.session.token')).toBe('tok'));
  });

  it('signs in with one click as a demo customer', async () => {
    respond(200, { token: 'tok', customer: customerFixture });
    renderWithProviders(<EmailGate />);
    await userEvent.click(screen.getByRole('button', { name: /bram@example\.com/ }));
    await vi.waitFor(() => expect(sessionStorage.getItem('fena.session.token')).toBe('tok'));
    const [, init] = vi.mocked(fetch).mock.calls[0] ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({ email: 'bram@example.com' });
  });

  it('hides the demo customers in a production build without VITE_DEV_TOOLS', () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_DEV_TOOLS', '');
    renderWithProviders(<EmailGate />);
    expect(screen.queryByRole('button', { name: /alice@example\.com/ })).not.toBeInTheDocument();
    vi.unstubAllEnvs();
  });
});
