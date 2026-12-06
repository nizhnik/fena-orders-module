import { CustomerDto } from '@fena/contracts';

const TOKEN_KEY = 'fena.session.token';
const CUSTOMER_KEY = 'fena.session.customer';
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function getSessionToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

function parseCustomer(raw: string): CustomerDto | null {
  try {
    const parsed = CustomerDto.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

let cached: { raw: string; customer: CustomerDto | null } | null = null;

/** Referentially stable between calls while the stored value is unchanged (safe for useSyncExternalStore). */
export function getSessionCustomer(): CustomerDto | null {
  const raw = sessionStorage.getItem(CUSTOMER_KEY);
  if (!raw) return null;
  if (cached?.raw === raw) return cached.customer;
  const customer = parseCustomer(raw);
  cached = { raw, customer };
  return customer;
}

export function setSession(token: string, customer: CustomerDto): void {
  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem(CUSTOMER_KEY, JSON.stringify(customer));
  notify();
}

export function clearSession(): void {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(CUSTOMER_KEY);
  notify();
}

/** For useSyncExternalStore; returns the unsubscribe function. */
export function subscribeSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
