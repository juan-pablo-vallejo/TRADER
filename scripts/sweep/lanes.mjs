// The sweep's lanes: phone cells shared out among lanes side by side, each with its own API
// port, database, API folder and, on this Mac, Metro and driver (ios-lanes.mjs and
// trader-android make them). A lane takes the longest cell left that it can run, so the run
// ends as evenly as it can.
//
//   node scripts/sweep/lanes.mjs <run folder> <lanes.json>
//
// lanes.json: { platform, cells: [names], devices: [{ device, profile }], lanes: [{ profile,
// device, phonePort, metroPort, apiDir, db, and maybe devicePort, driver, driverPort,
// ready }] }. A lane with a device (an emulator) runs its profile's cells on it; one without
// (this Mac's) takes a free device of the cell's profile from `devices`. Each cell is
// phone.mjs's, at its text size (lib.sh text_size), with the lane's environment; SWEEP_TREE
// and SWEEP_FINGERPRINT pass through. One line a cell as it ends; exit 0 when every cell is
// whole.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { Console } from "node:console";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { setTimeout } from "node:timers";
import { fileURLToPath } from "node:url";

const console = new Console(process.stdout, process.stderr);
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const [run, specFile] = process.argv.slice(2);
if (!run || !specFile) {
  console.error("usage: lanes.mjs <run folder> <lanes.json>");
  process.exit(64);
}
const spec = JSON.parse(readFileSync(specFile, "utf8"));

// A cell's name, <platform>-<profile>-<text>-<lang>, and its weight: the larger the text,
// the more stops a screen has; measured on the iPhone, a largest cell takes about three
// times a default one, a mid cell about twice.
const WEIGHT = { default: 1, mid: 2, largest: 3 };
const parse = (cell) => {
  const m = /^(ios|android)-(.+)-(default|mid|largest)-(en|es)$/.exec(cell);
  return m ? { cell, profile: m[2], text: m[3], lang: m[4] } : null;
};
const queue = spec.cells
  .map(parse)
  .filter((c) => c && c.cell.startsWith(`${spec.platform}-`))
  .sort((a, b) => WEIGHT[b.text] - WEIGHT[a.text]);

const textSize = (lane, size) =>
  spawnSync(
    "sh",
    ["-c", `. "${root}/apps/mobile/.maestro/lib.sh"; text_size "$1"`, "x", size],
    {
      env: { ...process.env, root, platform: spec.platform, device: lane.device },
      stdio: "inherit",
    },
  );

const runCell = (lane, c) =>
  new Promise((ok) => {
    const child = spawn(
      "node",
      [
        join(here, "phone.mjs"),
        join(run, c.cell),
        "--platform",
        spec.platform,
        "--device",
        lane.device,
        "--text",
        c.text,
        "--lang",
        c.lang,
        "--profile",
        c.profile,
      ],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          TRADER_API_PORT: String(lane.phonePort),
          TRADER_METRO_PORT: String(lane.metroPort),
          TRADER_API_DIR: lane.apiDir,
          TRADER_SWEEP_DB: lane.db,
          ...(lane.devicePort ? { TRADER_DEVICE_API_PORT: String(lane.devicePort) } : {}),
          ...(lane.driver ? { SWEEP_DRIVER: lane.driver } : {}),
          ...(lane.driverPort ? { SWEEP_DRIVER_PORT: String(lane.driverPort) } : {}),
        },
      },
    );
    child.on("close", (code) => ok(code === 0));
  });

let whole = 0;
// Lanes with no device of their own (this Mac's) share spec.devices: a lane takes the longest
// cell left whose profile has a device free, and drives that device while the cell runs. A
// command-line lane takes the shortest instead: it runs at about half an mcp lane's speed
// (a default cell 774 s against 450), so the two meet in the middle of the queue.
const pool = (spec.devices ?? []).map((d) => ({ ...d, busy: false }));
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const take = async (lane) => {
  for (;;) {
    if (lane.device) {
      const i = queue.findIndex((c) => c.profile === lane.profile);
      return i < 0 ? null : { c: queue.splice(i, 1)[0], at: lane };
    }
    if (!queue.some((c) => pool.some((d) => d.profile === c.profile))) return null;
    const runnable = (c) => pool.some((d) => d.profile === c.profile && !d.busy);
    const i =
      lane.driver === "cli" ? queue.findLastIndex(runnable) : queue.findIndex(runnable);
    if (i >= 0) {
      const [c] = queue.splice(i, 1);
      const d = pool.find((d) => d.profile === c.profile && !d.busy);
      d.busy = true;
      const at = { ...lane, device: d.device };
      if (lane.driver === "cli" && d.driverPort) at.driverPort = d.driverPort;
      return { c, at, free: () => (d.busy = false) };
    }
    await pause(2000);
  }
};
const worker = async (lane) => {
  for (;;) {
    const got = await take(lane);
    if (got === null) break;
    const { c, at, free } = got;
    // The lane's device answers, or is brought back (trader-android's `ready`); one that
    // cannot be gives its cell back and the lane ends.
    if (
      at.ready &&
      spawnSync("sh", ["-c", at.ready], { stdio: "inherit" }).status !== 0
    ) {
      queue.push(c);
      free?.();
      console.log(`lane ${at.device}: the device did not come back; the lane ends`);
      break;
    }
    textSize(at, c.text);
    const t0 = Date.now();
    const ok = await runCell(at, c);
    textSize(at, "default");
    free?.();
    if (ok) whole += 1;
    console.log(
      `lane ${lane.driver ?? lane.device}: ${c.cell} on ${at.device} ${ok ? "whole" : "not whole"}, ${Math.round((Date.now() - t0) / 1000)} s`,
    );
    // Once more at the end of the queue: started again, a cell goes on from its flows not
    // done, and what stops it (Maestro's Android driver dying, as often as twice in a run,
    // measured) is gone by then.
    if (!ok && !c.again) queue.push({ ...c, again: true });
  }
};
await Promise.all(spec.lanes.map(worker));
const left = queue.map((c) => c.cell);
if (left.length) console.log(`no lane for: ${left.join(" ")}`);
console.log(
  `lanes: ${whole} cells whole of ${spec.cells.filter((c) => c.startsWith(`${spec.platform}-`)).length}`,
);
process.exit(
  left.length === 0 &&
    whole === spec.cells.filter((c) => c.startsWith(`${spec.platform}-`)).length
    ? 0
    : 1,
);
