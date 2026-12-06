import { screen, waitFor, within } from '@testing-library/react';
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

  it('stays open and locks the trigger while loading, then closes when done', async () => {
    const props = { label: 'Cancel order', confirmText: 'Cancel this order?', onConfirm: vi.fn() };
    const { rerender } = renderWithProviders(<ConfirmAction {...props} loading={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    await screen.findByText('Cancel this order?');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel order' }));
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    rerender(<ConfirmAction {...props} loading />);
    expect(screen.getByText('Cancel this order?')).toBeInTheDocument();
    const [trigger, confirm] = screen.getAllByRole('button', { name: 'Cancel order', hidden: true });
    expect(trigger).toBeDisabled();
    expect(confirm).toBeDisabled();
    rerender(<ConfirmAction {...props} loading={false} />);
    await waitFor(() => expect(screen.queryByText('Cancel this order?')).not.toBeInTheDocument(), { timeout: 3000 });
  });
});
