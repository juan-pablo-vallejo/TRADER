// This Mac's iPhone lanes (scripts/sweep/mac.sh): SWEEP_LANES (2) lanes side by side, each
// with its own Metro, API port, API folder and database, taking the run's iPhone cells from
// the simulators of the matrix (lanes.mjs). The first drives its simulator through maestro
// mcp; the rest through the command line, as one Mac holds one mcp session's runner (port
// 22087) and no more. The simulators are found by name on iOS 26.2 (two are named "iPhone
// 17", a runtime apart), each booted and waited for, and the same build of the app put on
// each. The run refuses to start with a simulator missing, two builds it cannot choose
// between, or a Metro port taken. The simulators share this Mac's
// loopback and a bundle carries its API's address (apps/mobile/src/config.ts): each lane's
// Metro is started with its own EXPO_PUBLIC_API_URL.
//
//   node scripts/sweep/ios-lanes.mjs <run folder>
//
// SWEEP_CELLS, when set, narrows the run to the cells named (a measurement, a retry).
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { Console } from "node:console";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { setTimeout } from "node:timers";
import { fileURLToPath } from "node:url";

const console = new Console(process.stdout, process.stderr);
const { fetch } = globalThis;
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const run = process.argv[2];
if (!run) {
  console.error("usage: ios-lanes.mjs <run folder>");
  process.exit(64);
}
const RUNTIME = "com.apple.CoreSimulator.SimRuntime.iOS-26-2";
// The simulators of the matrix, every one booted; the lanes share them (lanes.mjs).
const SIMULATORS = [
  { name: "iPhone 17 Pro Max", profile: "iphone-17-pro-max" },
  { name: "iPhone 17", profile: "iphone-17" },
  { name: "iPhone SE (3rd generation)", profile: "iphone-se-3rd-generation" },
];
// Two lanes: a third raises the load past 10 and swap by a gigabyte, and slows a cell beside
// it 12% (measured).
const count = Number(process.env.SWEEP_LANES ?? 2);
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const simctl = (...a) => spawnSync("xcrun", ["simctl", ...a], { encoding: "utf8" });
const devices = () =>
  JSON.parse(simctl("list", "devices", "-j").stdout).devices[RUNTIME] ?? [];
const find = (name) => devices().find((d) => d.name === name && d.isAvailable);

// Each simulator its own runner port for the command line (cli.mjs): a lane that moves to
// another simulator and kept its port reached the runner it left on the last one, and drove
// that phone.
const pool = SIMULATORS.map((s, i) => {
  const sim = find(s.name);
  if (!sim) {
    console.error(`ios-lanes: no simulator named ${s.name} on iOS 26.2`);
    process.exit(69);
  }
  return { name: s.name, device: sim.udid, profile: s.profile, driverPort: 22101 + i };
});
const lanes = Array.from({ length: count }, (_, i) => {
  const n = i + 1;
  return {
    name: `lane ${n}`,
    phonePort: 3100 + n,
    metroPort: 8090 + n,
    apiDir: join(homedir(), "Library/Caches/TRADER/sweep-lanes", String(n), "apps/web"),
    db: `trader_demo_lane${n}`,
    // The first lane on maestro mcp, whose runner takes port 22087 and cannot be given
    // another; the others on the command line, on the port of the simulator they drive.
    driver: n === 1 ? "mcp" : "cli",
  };
});
const listening = (port) =>
  spawnSync("sh", ["-c", `lsof -ti tcp:${port} -sTCP:LISTEN`], {
    encoding: "utf8",
  }).stdout.trim();
for (const l of lanes)
  if (listening(l.metroPort)) {
    console.error(`ios-lanes: port ${l.metroPort} is taken; Metro's for lane ${l.name}`);
    process.exit(69);
  }

// Booted, waited for, the app on each.
const app = (udid) => simctl("get_app_container", udid, "app.jpteq.trader").stdout.trim();
for (const d of pool) simctl("boot", d.device);
for (const d of pool) simctl("bootstatus", d.device, "-b");
// One build on all of them: the one last made in this checkout (apps/mobile/ios.sh), else
// the one a simulator holds. A build older than the code opens on the native module it
// lacks, so two different ones, and none made here to tell which is right, stop the run.
const made = join(
  root,
  "apps/mobile/ios/build/Build/Products/Debug-iphonesimulator/TRADER.app",
);
const id = (path) =>
  createHash("sha256")
    .update(readFileSync(join(path, "TRADER.debug.dylib")))
    .digest("hex");
const held = pool.map((d) => ({ ...d, path: app(d.device) }));
const source = existsSync(made) ? made : held.find((d) => d.path)?.path;
if (!source) {
  console.error("ios-lanes: no simulator has the app: pnpm ios first");
  process.exit(69);
}
const other = held.filter((d) => d.path && id(d.path) !== id(source));
if (other.length > 0 && source !== made) {
  console.error(
    `ios-lanes: ${other.map((d) => d.name).join(" and ")} and ${held.find((d) => d.path === source).name} hold different builds of the app: pnpm ios here, or take the older one off (xcrun simctl uninstall <udid> app.jpteq.trader)`,
  );
  process.exit(69);
}
for (const d of held)
  if (!d.path || other.includes(d)) simctl("install", d.device, source);

// Each lane's API folder: a copy of apps/web at the same depth, the rest of the root linked,
// outside the repository so the tree's id holds (next dev locks the folder it runs in).
for (const l of lanes) {
  const top = resolve(l.apiDir, "../..");
  mkdirSync(join(top, "apps"), { recursive: true });
  spawnSync("rsync", [
    "-a",
    "--delete",
    "--exclude",
    ".next",
    `${root}/apps/web/`,
    `${l.apiDir}/`,
  ]);
  for (const e of readdirSync(root))
    if (![".git", "apps", ".env.staging", ".DS_Store", ".lanes"].includes(e))
      spawnSync("ln", ["-sfn", join(root, e), join(top, e)]);
}

// One Metro a lane, each in a process group of its own, stopped whole at the end.
const metros = lanes.map((l) =>
  spawn(
    "pnpm",
    [
      "exec",
      "expo",
      "start",
      "--dev-client",
      "--localhost",
      "--port",
      String(l.metroPort),
    ],
    {
      cwd: join(root, "apps/mobile"),
      detached: true,
      stdio: "ignore",
      env: {
        ...process.env,
        EXPO_PUBLIC_DEV_IDENTITY: "enabled",
        EXPO_PUBLIC_API_URL: `http://localhost:${l.phonePort}`,
      },
    },
  ),
);
const stop = () => {
  for (const m of metros)
    try {
      process.kill(-m.pid, "SIGTERM");
    } catch {
      // Gone already.
    }
  for (const l of lanes)
    spawnSync("sh", ["-c", `. "${root}/apps/mobile/.maestro/lib.sh"; api_down`], {
      env: { ...process.env, root, TRADER_API_PORT: String(l.phonePort + 1000) },
    });
};
process.on("SIGTERM", () => (stop(), process.exit(143)));
process.on("SIGINT", () => (stop(), process.exit(130)));
for (const l of lanes)
  for (let i = 0; i < 90; i++) {
    const r = await fetch(`http://127.0.0.1:${l.metroPort}/status`).catch(() => null);
    if (r?.ok) break;
    await pause(2000);
  }

const all = JSON.parse(readFileSync(join(here, "cells.json"), "utf8")).cells;
const only = (process.env.SWEEP_CELLS ?? "").split(/\s+/).filter(Boolean);
const cells = all.filter(
  (c) => c.startsWith("ios-") && (only.length === 0 || only.includes(c)),
);
mkdirSync(run, { recursive: true });
const spec = join(run, ".ios-lanes.json");
writeFileSync(
  spec,
  JSON.stringify({ platform: "ios", cells, devices: pool, lanes }, null, 2),
);
const code = await new Promise((ok) =>
  spawn("node", [join(here, "lanes.mjs"), run, spec], {
    stdio: "inherit",
    env: process.env,
  }).on("close", ok),
);
stop();
process.exit(existsSync(spec) ? code : 1);
