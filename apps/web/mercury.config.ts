import { defineConfig } from "@playwright/test";

export default defineConfig({
  testMatch: "**/mercury.spec.ts",
  timeout: 90000,
  use: { channel: process.env.PLAYWRIGHT_CHANNEL },
  webServer: {
    command: "python -m uvicorn shop:app --port 8101",
    cwd: "../demo-app",
    url: "http://127.0.0.1:8101",
    timeout: 180000,
  },
});
