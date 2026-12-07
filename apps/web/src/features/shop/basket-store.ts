export type BasketLine = { productId: string; quantity: number };

export const MIN_QUANTITY = 1;
export const MAX_QUANTITY = 100;

const keyFor = (customerId: string) => `basket:${customerId}`;
const listeners = new Set<() => void>();
const EMPTY: BasketLine[] = [];

export const clampQuantity = (quantity: number, max: number = MAX_QUANTITY): number =>
  Math.min(max, MAX_QUANTITY, Math.max(MIN_QUANTITY, Math.trunc(quantity) || MIN_QUANTITY));

function parse(raw: string): BasketLine[] {
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return EMPTY;
    return value.flatMap((item): BasketLine[] => {
      const { productId, quantity } = (item ?? {}) as Partial<BasketLine>;
      return typeof productId === 'string' && typeof quantity === 'number'
        ? [{ productId, quantity: clampQuantity(quantity) }]
        : [];
    });
  } catch {
    return EMPTY;
  }
}

const cache = new Map<string, { raw: string; lines: BasketLine[] }>();

/** Keeps the previous object for every line whose quantity is unchanged, so memoised rows skip re-rendering. */
function reuseUnchanged(previous: BasketLine[], next: BasketLine[]): BasketLine[] {
  return next.map((line) =>
    previous.find((old) => old.productId === line.productId && old.quantity === line.quantity) ?? line);
}

/** Referentially stable while the stored value is unchanged (safe for useSyncExternalStore). */
export function readBasket(customerId: string | null): BasketLine[] {
  if (!customerId) return EMPTY;
  const raw = localStorage.getItem(keyFor(customerId));
  if (!raw) return EMPTY;
  const hit = cache.get(customerId);
  if (hit?.raw === raw) return hit.lines;
  const lines = reuseUnchanged(hit?.lines ?? EMPTY, parse(raw));
  cache.set(customerId, { raw, lines });
  return lines;
}

export function writeBasket(customerId: string, lines: BasketLine[]): void {
  if (lines.length === 0) localStorage.removeItem(keyFor(customerId));
  else localStorage.setItem(keyFor(customerId), JSON.stringify(lines));
  listeners.forEach((listener) => listener());
}

export const clearBasket = (customerId: string): void => writeBasket(customerId, []);

export function subscribeBasket(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
