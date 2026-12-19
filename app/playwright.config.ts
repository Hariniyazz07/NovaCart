
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  retries: 0,
  reporter: 'list',

  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  webServer: [
  {
    command: 'npm run dev',
    cwd: './backend',
    url: 'http://localhost:5000/api/health',
    reuseExistingServer: false,
    timeout: 120000,
    env: {
      RAZORPAY_WEBHOOK_SECRET: 'novacart-playwright-webhook-secret',
    },
  },
  {
    command: 'npm run dev -- --host 127.0.0.1',
    cwd: './frontend',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: false,
    timeout: 120000,
    env: {
      VITE_API_URL: 'http://localhost:5000/api',
    },
  },
],
});