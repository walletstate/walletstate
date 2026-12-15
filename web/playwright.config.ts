import { defineConfig, devices } from '@playwright/test';

// E2E runs against the docker compose stack (db + server + web) on the web origin.
// Build the images first: sbt "reload; server/Docker/publishLocal" and docker compose build web.
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/stack.setup.ts',
  globalTeardown: './e2e/stack.teardown.ts',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  reporter: [['list']],
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:8080',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'wide', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    {
      name: 'tablet',
      use: { ...devices['Desktop Chrome'], viewport: { width: 900, height: 700 } },
    },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
});
