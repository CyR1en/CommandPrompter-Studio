import { defineConfig } from "@playwright/test";

const live = process.env.STUDIO_URL;
const baseURL = live || "http://127.0.0.1:4183";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 75_000,
  expect: { timeout: 15_000 },
  retries: 0,
  reporter: "line",
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    actionTimeout: 20_000,
  },
  webServer: live
    ? undefined
    : {
        command: "npm exec vite -- preview --host 127.0.0.1 --port 4183 --strictPort",
        url: baseURL,
        reuseExistingServer: false,
        timeout: 90_000,
      },
});
