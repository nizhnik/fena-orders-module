import { useCallback, useSyncExternalStore } from 'react';
import { useSession } from '../../api/session';
import { clampQuantity, readBasket, subscribeBasket, writeBasket, type BasketLine } from './basket-store';

export type { BasketLine };

export function useBasket() {
  const { customer } = useSession();
  const customerId = customer?.id ?? null;
  const lines = useSyncExternalStore(subscribeBasket, () => readBasket(customerId));

  const update = useCallback(
    (change: (current: BasketLine[]) => BasketLine[]) => {
      if (customerId) writeBasket(customerId, change(readBasket(customerId)));
    },
    [customerId],
  );

  const add = useCallback(
    (productId: string) => update((current) =>
      current.some((line) => line.productId === productId)
        ? current.map((line) => (line.productId === productId ? { ...line, quantity: clampQuantity(line.quantity + 1) } : line))
        : [...current, { productId, quantity: 1 }]),
    [update],
  );
  const setQuantity = useCallback(
    (productId: string, quantity: number) => update((current) =>
      current.map((line) => (line.productId === productId ? { ...line, quantity: clampQuantity(quantity) } : line))),
    [update],
  );
  const remove = useCallback(
    (productId: string) => update((current) => current.filter((line) => line.productId !== productId)),
    [update],
  );
  const clear = useCallback(() => update(() => []), [update]);

  return { lines, add, setQuantity, remove, clear, count: lines.length };
}
