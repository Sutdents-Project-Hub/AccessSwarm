import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  workers: 3,
  retries: 0,
  projects: [
    { name: 'browser', testIgnore: '**/upload.spec.ts' },
    // Concurrent Chromium runs sometimes missed the picker event after a trusted Enter.
    // Failed traces still showed frame focus and active user activation.
    { name: 'native-file-chooser', testMatch: '**/upload.spec.ts', dependencies: ['browser'], workers: 1 },
  ],
  use: {
    baseURL: 'http://127.0.0.1:5181',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: 'pnpm dev',
    url: 'http://127.0.0.1:5181',
    reuseExistingServer: false,
    timeout: 20_000,
  },
})
