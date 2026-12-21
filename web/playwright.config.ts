import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Buys through every provider with test cards. Needs scripts/local-instance.sh running and the
// keys and ids in .env.local (or the environment, which wins). See README.md.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  testDir: "e2e",
  timeout: 4 * 60_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: 5,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:3530",
    actionTimeout: 30_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "connect", testMatch: "connect.setup.ts" },
    { name: "checkout", testMatch: "*.spec.ts", dependencies: ["connect"] },
  ],
  webServer: {
    command: "npm run build && npm run start",
    url: "http://localhost:3530",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
