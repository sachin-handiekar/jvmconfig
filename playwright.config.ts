import { defineConfig } from "@playwright/test";

const url = "http://localhost:4173";

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: url,
    // PW_CHANNEL=chrome uses an installed Chrome instead of Playwright's Chromium.
    channel: process.env.PW_CHANNEL,
    permissions: ["clipboard-read", "clipboard-write"],
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npx vite dev --port 4173 --strictPort",
    url,
    reuseExistingServer: !process.env.CI,
  },
});
