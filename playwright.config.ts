import { defineConfig, devices } from '@playwright/test'

/**
 * E2e — starts Vite and runs Chromium against the local app.
 * Fixtures: public/crop-test.png (crop/rotate + image-format harnesses).
 * Specs: e2e/crop-rotate-matrix.spec.ts, e2e/image-formats.spec.ts, e2e/compose-workspace.spec.ts
 * Manual format checklist: docs/格式测试流程.md
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: 'http://127.0.0.1:5177',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    viewport: { width: 1280, height: 900 },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5177 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:5177',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
