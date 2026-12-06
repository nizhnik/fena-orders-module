import { SessionResponse, type SessionRequest } from '@fena/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { apiRequest } from './client';
import { getSessionCustomer, getSessionToken, setSession, subscribeSession } from './session-store';

export function useSession() {
  const token = useSyncExternalStore(subscribeSession, getSessionToken);
  const customer = useSyncExternalStore(subscribeSession, getSessionCustomer);
  return { token, customer, isSignedIn: Boolean(token && customer) };
}

export function useStartSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: SessionRequest) =>
      apiRequest('/session', { method: 'POST', body: request, schema: SessionResponse }),
    onSuccess: ({ token, customer }) => {
      queryClient.clear();
      setSession(token, customer);
    },
  });
}
