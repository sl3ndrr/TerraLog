import { defineConfig, devices } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4173/TerraLog/'
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 40_000,
  workers: 2,
  reporter: 'list',
  use: { baseURL, trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: baseURL,
    timeout: 30_000,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', testMatch: '**/terralog.spec.ts', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'firefox', testMatch: '**/terralog.spec.ts', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } } },
    { name: 'webkit', testMatch: '**/terralog.spec.ts', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } } },
    {
      name: 'smartphone-webkit', testMatch: '**/devices.spec.ts', grep: /Smartphone/,
      use: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } },
    },
    {
      name: 'tablet-chromium', testMatch: '**/devices.spec.ts', grep: /Tablet/,
      use: { ...devices['Desktop Chrome'], hasTouch: true, isMobile: true, viewport: { width: 768, height: 1024 } },
    },
  ],
})
