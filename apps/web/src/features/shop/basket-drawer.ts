import { useSyncExternalStore } from 'react';

/**
 * Whether the basket drawer is open. A module store (not component state) so code outside the layout,
 * such as the "Added to basket" toast, can open it.
 */
let opened = false;
const listeners = new Set<() => void>();

function set(value: boolean): void {
  if (opened === value) return;
  opened = value;
  listeners.forEach((listener) => listener());
}

export const openBasketDrawer = (): void => set(true);
export const closeBasketDrawer = (): void => set(false);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useBasketDrawerOpened = (): boolean => useSyncExternalStore(subscribe, () => opened);
