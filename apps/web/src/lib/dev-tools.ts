/**
 * Dev builds, or production builds made with VITE_DEV_TOOLS=true (the docker compose demo).
 * The server stays the real gate for /dev/* routes; this only decides what the UI offers.
 */
export const isDevToolsBuild = (): boolean => import.meta.env.DEV || import.meta.env.VITE_DEV_TOOLS === 'true';
