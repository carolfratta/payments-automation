import { defineConfig, devices } from '@playwright/test';

const API_URL = 'http://localhost:3333';
const AUTH_FILE = '.auth/standard-user.json';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'api',
      testDir: './tests/api',
      use: {
        baseURL: API_URL,
        extraHTTPHeaders: { Authorization: 'Bearer qa-token-123' },
      },
    },
    {
      name: 'checkout',
      testDir: './tests/checkout',
      use: { ...devices['Desktop Chrome'], baseURL: API_URL },
    },
    {
      name: 'setup',
      testDir: './tests/setup',
      testMatch: /.*\.setup\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: 'https://www.saucedemo.com' },
    },
    {
      name: 'e2e',
      testDir: './tests/e2e',
      fullyParallel: false,
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], baseURL: 'https://www.saucedemo.com', storageState: AUTH_FILE },
    },
  ],
  webServer: {
    command: 'node mock-api/server.js',
    url: `${API_URL}/health`,
    reuseExistingServer: !process.env.CI,
  },
});
