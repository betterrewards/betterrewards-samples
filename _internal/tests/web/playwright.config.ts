import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { ROOT, SAMPLES } from "./providers";

// Buys through every web sample with test cards. Needs the local instance running
// (../../local-instance/instance.sh, or `npm run instance` in a sample) and the keys and ids in
// each sample's .env.local (or the environment, which wins). Samples without their settings are
// skipped; see README.md.
export default defineConfig({
  timeout: 4 * 60_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: 5,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    ...devices["Desktop Chrome"],
    actionTimeout: 30_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "connect", testMatch: "connect.setup.ts" },
    { name: "checkout", testMatch: "*.spec.ts", dependencies: ["connect"] },
  ],
  webServer: SAMPLES.map((sample) => ({
    command: "npm run build && npm run start",
    cwd: join(ROOT, sample.folder),
    url: `http://localhost:${sample.port}`,
    reuseExistingServer: true,
    timeout: 180_000,
  })),
});
