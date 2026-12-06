import { defineConfig, devices } from '@playwright/test';

/**
 * Runs against the docker compose stack (`docker compose up -d --build`), not a dev server.
 * One worker: all browser traffic reaches the API through the web container's proxy, i.e. from one IP,
 * so parallel specs would share the API's per-IP rate limit (100/min).
 */
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  globalSetup: './global-setup.ts',
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
