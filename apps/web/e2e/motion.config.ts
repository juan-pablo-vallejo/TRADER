// What moves in the office, recorded: `pnpm --filter @trader/web motion`, which rebuilds the
// demo database `trader_demo_motion` first. The look harness pictures a page at rest, with
// motion reduced; this is its other half. Every movement of motion.shots.ts at normal speed,
// in Chromium filmed at 60 pictures a second and in WebKit, whose recorder takes 25 at most,
// read from the page alone. The demo company on this machine and nothing else: a film of a
// deployed page would keep a session. It is not a test of anything: run by hand, out of
// `check`, CI and the deploy.
import { defineConfig, devices } from "@playwright/test";

const ORIGIN = "http://localhost:3000";
// The people whose day is the day of the run, written beside the demo (look-prepare.ts).
process.env.PREPARE_DB = "trader_demo_motion";
const viewport = { width: 1280, height: 800 };

export default defineConfig({
  testDir: ".",
  testMatch: "motion.shots.ts",
  globalSetup: "./look-prepare.ts",
  outputDir: process.env.E2E_OUTPUT_DIR ?? "./test-results",
  // One page at a time: a second one takes frames from the first.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  timeout: 180_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL: ORIGIN,
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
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
      POSTGRES_DB: "trader_demo_motion",
      DATABASE_URL: "",
      GOOGLE_MAPS_KEY: "",
      RESEND_API_KEY: "",
      MAIL_FROM: "",
      TRADER_DEV_IDENTITY: "enabled",
    },
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport } },
    { name: "webkit", use: { ...devices["Desktop Safari"], viewport } },
  ],
});
