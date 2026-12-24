import { defineConfig, devices } from '@playwright/test';

// End-to-end smoke test of the built web app. `npm run e2e` builds first; screenshots land in test-results/screens.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results/artifacts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  timeout: process.env.CI ? 120_000 : 60_000,
  // The studios and the wizard load when first opened; without a graphics card that can pass the 5 s default.
  expect: { timeout: 15_000 },
  use: { baseURL: process.env.LIFESIM_TEST_URL ?? 'http://127.0.0.1:4178', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, isMobile: false, hasTouch: true } },
  ],
  webServer: process.env.LIFESIM_TEST_URL
    ? undefined
    : {
        command: 'npx vite preview --port 4178 --strictPort --host 127.0.0.1',
        cwd: 'apps/web',
        url: 'http://127.0.0.1:4178',
        reuseExistingServer: false,
        timeout: 30_000,
      },
});
