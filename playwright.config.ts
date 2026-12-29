import { defineConfig } from '@playwright/test';

// Needs the platform on http://localhost:8080 (see README). Uses the installed Chrome.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 60_000,
  use: { baseURL: 'http://localhost:5173', channel: 'chrome', actionTimeout: 10_000, locale: 'pt-BR', screenshot: 'only-on-failure' },
  webServer: { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: true },
});
