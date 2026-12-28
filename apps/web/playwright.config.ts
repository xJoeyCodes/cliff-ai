import { defineConfig } from "@playwright/test";

export default defineConfig({
  timeout: 90000,
  testDir: "./tests",
  use: {
    channel: process.env.PLAYWRIGHT_CHANNEL,
    baseURL: "http://127.0.0.1:3000",
  },
  webServer: {
    command: "node node_modules/next/dist/bin/next start --hostname 127.0.0.1",
    url: "http://127.0.0.1:3000",
    timeout: 240000,
  },
});
