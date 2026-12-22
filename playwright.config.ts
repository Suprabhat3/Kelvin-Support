import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3101";

export default defineConfig({
  webServer: { command: "pnpm demo --test", url: baseURL, timeout: 180_000, reuseExistingServer: false },
  testDir: "./e2e",
  testMatch: "**/*.pw.ts",
  outputDir: "./out/playwright",
  reporter: "list",
  use: {
    baseURL,
    channel: process.env.CHROME_CHANNEL || undefined,
    timezoneId: "America/Los_Angeles",
    viewport: { width: 1366, height: 800 },
  },
});
