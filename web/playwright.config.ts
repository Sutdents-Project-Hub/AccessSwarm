import { defineConfig } from '@playwright/test'

const port = Number(process.env.E2E_PORT ?? 5181)
const origin = `http://127.0.0.1:${port}`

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
    baseURL: origin,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: `pnpm dev --port ${port}`,
    url: origin,
    // Tests must never reach a paid model, even when a developer has a key in .env.local.
    env: { OPENAI_API_KEY: '' },
    reuseExistingServer: false,
    timeout: 20_000,
  },
})
