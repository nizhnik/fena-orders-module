import { act, screen } from '@testing-library/react';
import { renderWithProviders } from '../test/render';
import { ExpiryCountdown } from './ExpiryCountdown';

describe('ExpiryCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-07T10:00:00.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('counts down and calls onExpired at zero', () => {
    const onExpired = vi.fn();
    renderWithProviders(<ExpiryCountdown expiresAt="2026-12-07T10:10:00.000Z" onExpired={onExpired} />);
    expect(screen.getByText('10:00')).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByText('09:59')).toBeInTheDocument();
    expect(onExpired).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(599_000));
    expect(screen.getByText('00:00')).toBeInTheDocument();
    expect(onExpired).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(5000));
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it('announces politely only at 5:00 and 1:00', () => {
    renderWithProviders(<ExpiryCountdown expiresAt="2026-12-07T10:10:00.000Z" onExpired={() => undefined} />);
    const live = screen.getByRole('status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toBeEmptyDOMElement();
    act(() => void vi.advanceTimersByTime(300_000));
    expect(live).toHaveTextContent('5 minutes left to pay');
    act(() => void vi.advanceTimersByTime(30_000));
    expect(live.textContent).toBe('5 minutes left to pay');
    act(() => void vi.advanceTimersByTime(209_000));
    expect(live.textContent).toBe('5 minutes left to pay');
    act(() => void vi.advanceTimersByTime(1000));
    expect(live.textContent).toBe('1 minute left to pay');
    act(() => void vi.advanceTimersByTime(30_000));
    expect(live.textContent).toBe('1 minute left to pay');
  });
});
