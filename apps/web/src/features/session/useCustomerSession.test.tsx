import { act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { getSessionToken, setSession } from '../../api/session-store';
import { customerFixture } from '../../test/fixtures';
import { readBasket, writeBasket } from '../shop/basket-store';
import { useCustomerSession } from './useCustomerSession';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>
);

describe('useCustomerSession', () => {
  it('signOut clears the session and that customer basket', () => {
    setSession('tok', customerFixture);
    writeBasket(customerFixture.id, [{ productId: 'p1', quantity: 2 }]);
    const { result } = renderHook(() => useCustomerSession(), { wrapper });
    act(() => result.current.signOut());
    expect(getSessionToken()).toBeNull();
    expect(readBasket(customerFixture.id)).toEqual([]);
  });
});
