// How soon an office screen shows its first row, on this machine:
//
//   pnpm --filter @trader/api demo --db trader_demo_timing --reset
//   pnpm --filter @trader/web exec playwright test -c e2e/first-row.config.ts
//
// It starts its own `next dev` on loopback with the development sign-in, against the demo
// database named here, so nothing else may hold port 3000. It is not a test of anything and
// is never part of `check`, CI or the deploy; its file's name keeps it out of the staging
// suite, which loads `*.spec.ts`. A cold read under `next dev` includes compiling the
// screen, which a deployment never does: compare cold with cold, warm with warm.
import { defineConfig, devices } from "@playwright/test";

const ORIGIN = "http://localhost:3000";

export default defineConfig({
  testDir: ".",
  testMatch: "first-row.run.ts",
  outputDir: process.env.E2E_OUTPUT_DIR ?? "./test-results",
  workers: 1,
  retries: 0,
  reporter: "list",
  timeout: 600_000,
  use: {
    baseURL: ORIGIN,
    trace: "off",
    video: "off",
    screenshot: "off",
  },
  webServer: {
    command: "pnpm exec next dev --webpack -H 127.0.0.1 -p 3000",
    cwd: process.cwd(),
    url: `${ORIGIN}/api/ready`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      POSTGRES_DB: "trader_demo_timing",
      DATABASE_URL: "",
      TRADER_DEV_IDENTITY: "enabled",
    },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
