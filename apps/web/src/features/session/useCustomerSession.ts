import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useSession, useStartSession } from '../../api/session';
import { clearSession } from '../../api/session-store';
import { clearBasket } from '../shop/basket-store';

export function useCustomerSession() {
  const { customer } = useSession();
  const start = useStartSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const signIn = async (email: string): Promise<void> => {
    await start.mutateAsync({ email: email.trim() });
  };

  const signOut = (): void => {
    if (customer) clearBasket(customer.id);
    clearSession();
    queryClient.clear();
    navigate('/');
  };

  return { customer, signIn, signOut, isLoading: start.isPending, error: start.error };
}
