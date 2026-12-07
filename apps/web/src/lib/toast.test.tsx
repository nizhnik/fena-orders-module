import { screen } from '@testing-library/react';
import { act } from 'react';
import { renderWithProviders } from '../test/render';
import { showToast } from './toast';

describe('showToast', () => {
  it('announces politely as a status, not as an interrupting alert', async () => {
    renderWithProviders(<p>page</p>);
    act(() => showToast({ title: 'Order cancelled', message: 'Order FN-000001 is cancelled.' }));
    const toast = await screen.findByRole('status');
    expect(toast).toHaveTextContent('Order cancelled');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
