import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/ui',
  workers: 1,
  timeout: 45_000,
  use: {
    baseURL: 'http://127.0.0.1:8127',
    launchOptions: process.env.UPSTATION_CHROMIUM ? { executablePath: process.env.UPSTATION_CHROMIUM } : {},
  },
  webServer: { command: 'node tests/server.mjs', url: 'http://127.0.0.1:8127', reuseExistingServer: false },
});
