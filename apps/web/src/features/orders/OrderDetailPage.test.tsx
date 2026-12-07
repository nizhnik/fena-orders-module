import type { OrderDetailDto } from '@fena/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import { setSession } from '../../api/session-store';
import { customerFixture } from '../../test/fixtures';
import { failure, ok, orderFixture } from '../../test/order-fixtures';
import { renderWithProviders } from '../../test/render';
import { readBasket } from '../shop/basket-store';
import { OrderDetailPage } from './OrderDetailPage';

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;
function stubApi(handler: Handler) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => handler(url, init));
  vi.stubGlobal('fetch', fetchMock);
  return { calls: (suffix: string) => fetchMock.mock.calls.filter(([url]) => String(url).endsWith(suffix)) };
}
const withActions = (allowedActions: OrderDetailDto['allowedActions'], extra: Partial<OrderDetailDto> = {}): OrderDetailDto =>
  ({ ...orderFixture, allowedActions, ...extra });
const renderPage = () => renderWithProviders(
  <Routes>
    <Route path="/orders/:id" element={<OrderDetailPage />} />
    <Route path="/orders" element={<p>Orders list</p>} />
    <Route path="/checkout" element={<p>Checkout page</p>} />
  </Routes>,
  { route: '/orders/o1' },
);

beforeEach(() => setSession('tok', customerFixture));
afterEach(() => vi.unstubAllGlobals());

describe('OrderDetailPage', () => {
  it('renders only the actions the server allows', async () => {
    stubApi(() => ok(withActions(['request_refund'], { orderStatus: 'confirmed', paymentStatus: 'paid' })));
    renderPage();
    expect(await screen.findByRole('button', { name: 'Request refund' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument();
  });

  it('shows the payment panel and Cancel when payment can be approved', async () => {
    stubApi(() => ok(withActions(['approve_payment', 'decline_payment', 'cancel'])));
    renderPage();
    expect(await screen.findByText('Authorise in your bank app')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Decline' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel order' })).toBeInTheDocument();
  });

  it('shows the declined message after a declined attempt', async () => {
    const attempt = { id: 'a1', outcome: 'declined', declineReason: null, amountMinor: 4918, late: false, createdAt: '2026-12-07T10:01:00.000Z' } as const;
    stubApi(() => ok(withActions(['approve_payment', 'decline_payment', 'cancel'], { paymentAttempts: [attempt] })));
    renderPage();
    expect(await screen.findByText('Payment declined — try again')).toBeInTheDocument();
  });

  it('approves with an idempotency key and shows the returned order', async () => {
    const approved = withActions(['request_refund'], { orderStatus: 'confirmed', paymentStatus: 'paid' });
    let current = withActions(['approve_payment', 'decline_payment', 'cancel']);
    const api = stubApi((url, init) => {
      if (init?.method === 'POST') current = approved;
      return ok(current, init?.method === 'POST' ? 201 : 200);
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('button', { name: 'Request refund' })).toBeInTheDocument();
    expect(await screen.findByText('Payment received')).toBeInTheDocument();
    const [, init] = api.calls('/payment-attempts')[0]!;
    expect(new Headers(init?.headers).get('idempotency-key')).toBeTruthy();
    expect(JSON.parse(String(init?.body))).toEqual({ outcome: 'approved' });
  });

  it('checks the order instead of showing an error when approve hits a network error', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let gets = 0;
    const api = stubApi(async (url, init) => {
      if (init?.method === 'POST') throw new TypeError('offline');
      gets += 1;
      if (gets > 1) await gate;
      return ok(withActions(['approve_payment', 'decline_payment', 'cancel']));
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(/Checking payment status/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await waitFor(() => expect(gets).toBeGreaterThan(1));
    expect(api.calls('/payment-attempts')).toHaveLength(1);
    release();
  });

  it('refetches and shows the expired order when Approve is refused as too late', async () => {
    let current = withActions(['approve_payment', 'decline_payment', 'cancel']);
    const expired = withActions(['reorder'], { orderStatus: 'cancelled', paymentStatus: 'expired' });
    stubApi((url, init) => {
      if (init?.method === 'POST') {
        current = expired;
        return failure('INVALID_TRANSITION', 409);
      }
      return ok(current);
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This order has changed');
    expect(await screen.findByRole('button', { name: 'Reorder' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });

  it('shows the timeline in chronological order with human labels', async () => {
    const event = (id: string, type: OrderDetailDto['events'][number]['type'], createdAt: string) => ({ id, type, data: {}, createdAt });
    stubApi(() => ok(withActions([], {
      events: [
        event('e2', 'payment_approved', '2026-12-07T10:02:00.000Z'),
        event('e1', 'order_created', '2026-12-07T10:00:00.000Z'),
      ],
    })));
    renderPage();
    const items = await screen.findAllByTestId('timeline-event');
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Order placed'), expect.stringContaining('Payment approved'),
    ]);
  });

  it('shows email status with attempts and offers resend for failed emails', async () => {
    const note = { id: 'n1', type: 'order_confirmation', status: 'failed', attempts: 2, lastError: 'boom', sentAt: null } as const;
    const api = stubApi((url, init) => (init?.method === 'POST' ? ok(withActions([]), 202) : ok(withActions(['resend_notification'], { notifications: [note] }))));
    renderPage();
    expect(await screen.findByText(/Failed after 2 attempts/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Resend email' }));
    await waitFor(() => expect(api.calls('/notifications/n1/resend')).toHaveLength(1));
  });

  it('reorders: replaces the basket with the order lines and goes to checkout', async () => {
    stubApi(() => ok(withActions(['reorder'], { paymentStatus: 'expired' })));
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Reorder' }));
    expect(await screen.findByText('Checkout page')).toBeInTheDocument();
    expect(readBasket(customerFixture.id)).toEqual([{ productId: 'p1', quantity: 2 }]);
    expect(await screen.findByText('Basket refilled')).toBeInTheDocument();
  });

  it('cancels through a confirmation', async () => {
    const api = stubApi((url, init) => (init?.method === 'POST' ? ok(withActions([], { paymentStatus: 'cancelled' })) : ok(withActions(['cancel']))));
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel order' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    await waitFor(() => expect(api.calls('/cancel')).toHaveLength(1));
    expect(await screen.findByText('Order cancelled')).toBeInTheDocument();
  });

  it('shows an empty state with a link back for an unknown order', async () => {
    stubApi(() => failure('ORDER_NOT_FOUND', 404));
    renderPage();
    expect(await screen.findByRole('link', { name: 'Back to orders' })).toBeInTheDocument();
  });

  it('shows an error alert when loading fails', async () => {
    stubApi(() => failure('INTERNAL', 500));
    renderPage();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  describe('idempotency keys', () => {
    const keyOf = (call?: unknown[]) => new Headers((call?.[1] as RequestInit).headers).get('idempotency-key');
    const paid = withActions(['request_refund'], { orderStatus: 'confirmed', paymentStatus: 'paid' });

    it('reuses the key when Request refund is retried after a network error with unchanged state', async () => {
      let posts = 0;
      const api = stubApi((url, init) => {
        if (init?.method === 'POST') { posts += 1; if (posts === 1) throw new TypeError('offline'); }
        return ok(paid);
      });
      renderPage();
      const open = async () => {
        if (!screen.queryByRole('dialog')) await userEvent.click(await screen.findByRole('button', { name: 'Request refund' }));
        await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Request refund' }));
      };
      await open();
      await waitFor(() => expect(api.calls('/refunds')).toHaveLength(1));
      await open();
      await waitFor(() => expect(api.calls('/refunds')).toHaveLength(2));
      const [first, second] = api.calls('/refunds');
      expect(keyOf(second)).toBe(keyOf(first));
    });

    it('uses a different key for Retry refund than for the earlier Request refund', async () => {
      let current = paid;
      const api = stubApi((url, init) => {
        if (init?.method === 'POST') current = withActions([], { paymentStatus: 'refund_pending' });
        return ok(current, init?.method === 'POST' ? 202 : 200);
      });
      const { queryClient } = renderPage();
      await userEvent.click(await screen.findByRole('button', { name: 'Request refund' }));
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Request refund' }));
      await waitFor(() => expect(api.calls('/refunds')).toHaveLength(1));
      current = withActions(['retry_refund'], { orderStatus: 'confirmed', paymentStatus: 'refund_failed' });
      await queryClient.invalidateQueries();
      await userEvent.click(await screen.findByRole('button', { name: 'Retry refund' }));
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Retry refund' }));
      await waitFor(() => expect(api.calls('/refunds')).toHaveLength(2));
      const [first, second] = api.calls('/refunds');
      expect(keyOf(second)).not.toBe(keyOf(first));
    });

    it('uses different keys for Resend on different notifications', async () => {
      const note = (id: string) => ({ id, type: 'order_confirmation', status: 'failed', attempts: 3, lastError: null, sentAt: null } as const);
      const order = withActions(['resend_notification'], { notifications: [note('n1'), note('n2')] });
      const api = stubApi((url, init) => ok(order, init?.method === 'POST' ? 202 : 200));
      renderPage();
      const buttons = await screen.findAllByRole('button', { name: /Resend/ });
      await userEvent.click(buttons[0]!);
      await waitFor(() => expect(api.calls('/notifications/n1/resend')).toHaveLength(1));
      await userEvent.click(buttons[1]!);
      await waitFor(() => expect(api.calls('/notifications/n2/resend')).toHaveLength(1));
      expect(keyOf(api.calls('/notifications/n2/resend')[0])).not.toBe(keyOf(api.calls('/notifications/n1/resend')[0]));
    });

    it('sends Decline as declined with a key different from Approve', async () => {
      const api = stubApi(() => ok(withActions(['approve_payment', 'decline_payment', 'cancel'])));
      renderPage();
      await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
      await waitFor(() => expect(api.calls('/payment-attempts')).toHaveLength(1));
      await userEvent.click(screen.getByRole('button', { name: 'Decline' }));
      await waitFor(() => expect(api.calls('/payment-attempts')).toHaveLength(2));
      const [approve, decline] = api.calls('/payment-attempts');
      expect(JSON.parse(String((decline![1] as RequestInit).body))).toEqual({ outcome: 'declined' });
      expect(keyOf(decline)).not.toBe(keyOf(approve));
    });
  });

  it('renders Approve and Decline only when the server allows them', async () => {
    stubApi(() => ok(withActions(['approve_payment', 'cancel'])));
    renderPage();
    expect(await screen.findByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument();
  });
});
