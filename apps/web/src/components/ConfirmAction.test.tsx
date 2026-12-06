import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test/render';
import { ConfirmAction } from './ConfirmAction';

describe('ConfirmAction', () => {
  it('only confirms after the second click', async () => {
    const onConfirm = vi.fn();
    renderWithProviders(<ConfirmAction label="Cancel order" confirmText="Cancel this order?" onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(await screen.findByText('Cancel this order?')).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: 'Cancel order' });
    await userEvent.click(buttons[buttons.length - 1]!);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
