import { defineConfig } from '@playwright/test';

// Tests run against the built site served with production headers (scripts/serve-dist.mjs).
// Locally you can reuse an installed Chrome: PW_CHANNEL=chrome npm run test:e2e
const port = 4173;

export default defineConfig({
  testDir: 'tests',
  timeout: 45_000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    channel: process.env.PW_CHANNEL || undefined,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `PORT=${port} node scripts/serve-dist.mjs`,
    url: `http://localhost:${port}/`,
    reuseExistingServer: !process.env.CI,
  },
});
