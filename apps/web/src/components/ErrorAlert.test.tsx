import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '../api/client';
import { renderWithProviders } from '../test/render';
import { ErrorAlert } from './ErrorAlert';

describe('ErrorAlert', () => {
  it('names the product for OUT_OF_STOCK', () => {
    const error = new ApiError({ status: 409, code: 'OUT_OF_STOCK', message: 'x', details: { productName: 'Oak chair' } });
    renderWithProviders(<ErrorAlert error={error} />);
    expect(screen.getByText(/Oak chair/)).toBeInTheDocument();
  });

  it('offers retry for network errors', async () => {
    const onRetry = vi.fn();
    const error = new ApiError({ status: 0, code: 'NETWORK', message: 'down' });
    renderWithProviders(<ErrorAlert error={error} onRetry={onRetry} />);
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('falls back for unknown errors', () => {
    renderWithProviders(<ErrorAlert error={new Error('boom')} />);
    expect(screen.getByText(/something went wrong/i)).toBeInTheDocument();
  });
});
