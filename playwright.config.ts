import { defineConfig, devices } from "@playwright/test";

/**
 * Browser validation is opt-in. A missing target must never start a local
 * server using whichever DATABASE_URL happens to be present in `.env`.
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:0";

export default defineConfig({
  testDir: "./e2e/specs",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  outputDir: "artifacts/e2e/test-results",
  reporter: [
    ["list"],
    ["html", { outputFolder: "artifacts/e2e/playwright-report", open: "never" }],
    ["json", { outputFile: "artifacts/e2e/results.json" }],
    ["junit", { outputFile: "artifacts/e2e/results.xml" }],
  ],
  use: {
    baseURL,
    trace: process.env.IMADA_ISOLATED_EMAIL_QA === "1" ? "off" : "retain-on-failure",
    screenshot: "only-on-failure",
    video: process.env.IMADA_ISOLATED_EMAIL_QA === "1" ? "off" : "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    ...(process.env.IMADA_E2E_WEBKIT === "1"
      ? [{ name: "webkit", use: { ...devices["Desktop Safari"] } }]
      : []),
  ],
});
