import { defineConfig, devices } from "@playwright/test";

const chromium = process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : undefined;
export default defineConfig({
  testDir: "tests/browser",
  timeout: 75_000,
  expect: { timeout: 18_000 },
  use: { baseURL: process.env.BUNDLEKIT_TEST_URL ?? "http://127.0.0.1:3100", launchOptions: chromium, trace: "retain-on-failure" },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }, { name: "mobile", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" } }],
  webServer: process.env.BUNDLEKIT_TEST_URL ? undefined : { command: "npm run dev", url: "http://127.0.0.1:3100", reuseExistingServer: true, timeout: 90_000 },
});
