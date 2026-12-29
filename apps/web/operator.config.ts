import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./live",
  workers: 1,
  retries: 0,
  use: {
    channel: process.env.PLAYWRIGHT_CHANNEL,
    baseURL: "http://127.0.0.1:3000",
    trace: "off",
    screenshot: "off",
    actionTimeout: 28000,
  },
  webServer: {
    reuseExistingServer: process.env.CLIFF_USE_RUNNING_DEMO === "1",
    command: "node node_modules/next/dist/bin/next start --hostname 127.0.0.1",
    url: "http://127.0.0.1:3000",
    timeout: 180000,
  },
});
