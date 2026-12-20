import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testMatch: /prod-build\.spec\.ts/,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: 'html',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'node --no-warnings scripts/serve-prod-preview.mjs',
    url: 'http://localhost:4173/api/health',
    reuseExistingServer: false,
    timeout: 20000,
    env: {
      ...process.env,
      PORT: '4173',
      EP2350_E2E_DEV_OTP: '1',
    },
  },
});
