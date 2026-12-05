import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  use: {
    baseURL: "http://127.0.0.1:3099",
    trace: "on-first-retry",
  },
  webServer: {
    command: "npx next start -p 3099",
    url: "http://127.0.0.1:3099/api/health",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
