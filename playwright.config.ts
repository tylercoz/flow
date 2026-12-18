import { defineConfig, devices } from '@playwright/test'
// Differs from the dev server's default, so a running `npm run dev` is never reused by mistake.
// E2E_PORT lets several runs work side by side, each with its own server.
const PORT = Number(process.env.E2E_PORT ?? 5199)
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Each run clears its output folders first, so side-by-side runs get their own.
  reporter: [['list'], ['html', { open: 'never', outputFolder: process.env.E2E_PORT ? `e2e-report/${PORT}` : 'e2e-report' }]],
  outputDir: process.env.E2E_PORT ? `e2e-results/${PORT}` : 'e2e-results',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 } } }],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
})
