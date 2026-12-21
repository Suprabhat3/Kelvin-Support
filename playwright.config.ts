import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.pw.ts",
  outputDir: "./out/playwright",
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3000",
    channel: process.env.CHROME_CHANNEL || undefined,
    timezoneId: "America/Los_Angeles",
    viewport: { width: 1366, height: 800 },
  },
});
