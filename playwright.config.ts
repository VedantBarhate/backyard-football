import { defineConfig, devices } from '@playwright/test';

const firefox = process.env.BACKYARD_BROWSER_ENGINE === 'firefox';

export default defineConfig({
  testDir: './tests/browser',
  timeout: 60_000,
  expect: { timeout: 20_000 },
  use: {
    ...(firefox ? devices['Desktop Firefox'] : devices['Desktop Chrome']),
    channel: firefox ? undefined : process.env.BACKYARD_BROWSER_CHANNEL,
  },
});
