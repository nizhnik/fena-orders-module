/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'true' shows the dev panel in a production build (docker compose demo only). */
  readonly VITE_DEV_TOOLS?: string;
}
