import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:8765',
    channel: process.env.MODSCOPE_BROWSER_CHANNEL || undefined,
    trace: 'retain-on-failure',
  },
})
