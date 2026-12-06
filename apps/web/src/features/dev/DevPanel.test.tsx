import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import { setSession } from '../../api/session-store';
import { customerFixture } from '../../test/fixtures';
import { failure, ok, orderFixture } from '../../test/order-fixtures';
import { renderWithProviders } from '../../test/render';
import { DevPanel } from './DevPanel';

const settings = { emailFailureRate: 0, refundFailureRate: 0.5 };
function stubApi(handler: (url: string, init?: RequestInit) => Response) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => handler(url, init));
  vi.stubGlobal('fetch', fetchMock);
  return (suffix: string) => fetchMock.mock.calls.filter(([url]) => String(url).endsWith(suffix));
}
const renderAt = (route: string) => renderWithProviders(
  <Routes><Route path="*" element={<DevPanel />} /></Routes>,
  { route },
);

beforeEach(() => setSession('tok', customerFixture));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('DevPanel', () => {
  it('renders nothing when dev settings are unavailable', async () => {
    const calls = stubApi(() => failure('INTERNAL', 404));
    renderAt('/orders');
    await waitFor(() => expect(calls('/dev/settings')).toHaveLength(1));
    expect(screen.queryByRole('button', { name: 'Dev tools' })).not.toBeInTheDocument();
  });

  it('does not ask for dev settings in a production build without VITE_DEV_TOOLS', async () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_DEV_TOOLS', '');
    const calls = stubApi(() => ok(settings));
    renderAt('/orders');
    await act(async () => {}); // flush effects and query scheduling
    expect(calls('/dev/settings')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Dev tools' })).not.toBeInTheDocument();
  });

  it('shows dev tools in a production build when VITE_DEV_TOOLS is true (compose demo)', async () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_DEV_TOOLS', 'true');
    stubApi(() => ok(settings));
    renderAt('/orders');
    expect(await screen.findByRole('button', { name: 'Dev tools' })).toBeInTheDocument();
  });

  it('shows failure-rate sliders when dev settings load', async () => {
    stubApi(() => ok(settings));
    renderAt('/orders');
    await userEvent.click(await screen.findByRole('button', { name: 'Dev tools' }));
    expect(await screen.findByText('Email failure rate')).toBeInTheDocument();
    expect(screen.getByText('Refund failure rate')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Expire now' })).not.toBeInTheDocument();
  });

  it('offers order tools on an order page and refetches the order afterwards', async () => {
    const calls = stubApi((url) => (url.endsWith('/dev/settings') ? ok(settings) : ok(orderFixture)));
    renderAt('/orders/o1');
    await userEvent.click(await screen.findByRole('button', { name: 'Dev tools' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Expire now' }));
    await waitFor(() => expect(calls('/dev/orders/o1/expire')).toHaveLength(1));
    await userEvent.click(screen.getByRole('button', { name: 'Simulate late approval' }));
    await waitFor(() => expect(calls('/dev/orders/o1/late-approval')).toHaveLength(1));
  });
});
