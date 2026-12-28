// One phone cell of the sweep: the steps of apps/mobile/.maestro/sweep/flows.json, flow by
// flow; above the default text, a stop each time a drag toward the screen's foot changes the
// tree. matrix.sh sets the text size and hands each cell here.
//
//   node scripts/sweep/phone.mjs <cell folder> --platform ios|android --device <id>
//     --text default|mid|largest --lang en|es --profile <name>
//
// From the environment: TRADER_API_PORT, the port the phone asks (3000: the bundle's
// EXPO_PUBLIC_API_URL on iOS, adb reverse's target on Android), on which this runs a proxy
// to the API's own port, 1000 above it, so the API can be cut off and given back at once
// and stays compiled; TRADER_API_DIR, TRADER_SWEEP_DB, TRADER_METRO_PORT as in lib.sh;
// SWEEP_TREE and SWEEP_FINGERPRINT, the run's two ids (trader-ws sweep); SWEEP_DRIVER, cli
// (the default) or mcp, the iPhone's.
//
// Each flow starts from a copy of the demo's template (lib.sh) plus its fixture, and its
// record is written to <cell>/cell.json when it ends. A failed flow runs once more from its
// reset; failing twice it is recorded failed and the cell goes on. Started again on a cell
// with a record, this goes on where it stopped: a done cell is left as it is; an unfinished
// cell on the same tree keeps its done flows and starts the app again (00-start) before its
// first flow not done; an unfinished cell of another tree (a harness edit since) starts
// over. Exit 0 when every flow is done.
import { spawn, spawnSync } from "node:child_process";
import {
  copyFileSync,
  openSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { Console } from "node:console";
import { setTimeout } from "node:timers";

import { cliDriver } from "./cli.mjs";
import { mcpDriver } from "./mcp.mjs";
import { middleOf, nextFlows, sameShape } from "./record.mjs";

const console = new Console(process.stdout, process.stderr);
const { fetch, AbortSignal } = globalThis;

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const maestro = join(root, "apps/mobile/.maestro");
const sweep = join(maestro, "sweep");
const plan = JSON.parse(readFileSync(join(sweep, "flows.json"), "utf8"));

const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i < 0 ? undefined : argv[i + 1];
};
const cellDir = argv[0];
const platform = opt("platform");
const device = opt("device");
const text = opt("text") ?? "default";
const lang = opt("lang") ?? "en";
const profile = opt("profile");
if (!cellDir || !["ios", "android"].includes(platform) || !device || !profile) {
  console.error(
    "usage: phone.mjs <cell folder> --platform ios|android --device <id> --text <t> --lang <l> --profile <p>",
  );
  process.exit(64);
}
const env = process.env;
const phonePort = Number(env.TRADER_API_PORT ?? 3000);
const apiPort = phonePort + 1000;
const db = env.TRADER_SWEEP_DB ?? "trader_demo_sweep";
const tree = env.SWEEP_TREE ?? "unknown";
const fingerprint = env.SWEEP_FINGERPRINT ?? "unknown";
const cell = `${platform}-${profile}-${text}-${lang}`;
mkdirSync(cellDir, { recursive: true });

const PEOPLE = {
  LUIS: "luis.herrera@demo.invalid",
  SAM: "sam.carter@demo.invalid",
  TOM: "tom.nguyen@demo.invalid",
  OMAR: "omar.haddad@demo.invalid",
  OFFICE: "office@demo.invalid",
  NUMBER: "4015550109",
};

// lib.sh's functions, each its own shell: the database's copy, its statements, the API.
const libEnv = {
  ...env,
  root,
  DB: db,
  platform,
  device,
  TRADER_API_PORT: String(apiPort),
};
function lib(fn, ...args) {
  const r = spawnSync("sh", ["-c", `. "${maestro}/lib.sh"; "$@"`, "lib", fn, ...args], {
    env: libEnv,
    encoding: "utf8",
  });
  if (r.status !== 0) throw new Error(`lib.sh ${fn}: ${r.stderr || r.stdout}`.trim());
  return r.stdout;
}

// The template every flow copies: the demo, and what every flow shares.
const SHARED = `
  update companies set phone = '(401) 555-0142', schedule_enforced = true;
  update jobs set notes = 'Gate code 4411. Park on the street.';
  insert into users (company_id, name, role, sign_in_phone)
  select company_id, 'Number Sign-in', 'worker', '+1${PEOPLE.NUMBER}' from users
  where email = '${PEOPLE.OFFICE}';
  delete from shifts a using users u, companies c
  where u.id = a.user_id and c.id = u.company_id and u.email = '${PEOPLE.SAM}'
    and a.work_date = (now() at time zone c.timezone)::date;`;

const today = (who) => `a.user_id = u.id and c.id = u.company_id and u.email = '${who}'
  and a.work_date = (now() at time zone c.timezone)::date`;
// What a flow or a step changes in the database.
const FIXTURES = {
  "luis-shift": () => lib("shift_now", PEOPLE.LUIS),
  "tom-shift": () => lib("shift_now", PEOPLE.TOM),
  // An admin turned the clock by notification on for the worker (People's switch).
  "luis-arrival": () =>
    lib("sql", `update users set arrival_offer = true where email = '${PEOPLE.LUIS}';`),
  // The worker on a break on his shift, for the admin's Today and Crew: started twenty
  // minutes ago and paused five, as his phone would have sent (suite.sh's earlier-day).
  "luis-on-break": () =>
    lib(
      "sql",
      // The entries first: a shift is locked only by a clock-in of its own, which the lock
      // names (the shifts table's trigger, check_shift_mutation).
      `insert into entries
         (id, company_id, worker_id, job_id, type, client_timestamp, server_timestamp,
          clock_skewed, clock_skew_ms, schema_version, time_set_by_user, captured_offline,
          initiator_user_id)
       select uuidv7(), u.company_id, u.id, j.id, t.type::entry_type, now() - t.ago,
         now() - t.ago, false, 0, 1, false, false, u.id
       from users u
       join jobs j on j.company_id = u.company_id and j.name = 'Whitmore exterior repaint'
       cross join (values ('started', interval '20 minutes'),
                          ('paused', interval '5 minutes')) t(type, ago)
       where u.email = '${PEOPLE.LUIS}'
       order by t.ago desc;
       update shifts a set locked_at = e.server_timestamp, locked_by_event_id = e.id
         from users u, companies c, entries e
         where ${today(PEOPLE.LUIS)} and e.worker_id = u.id and e.type = 'started'
           and e.client_timestamp > now() - interval '1 hour';`,
    ),
  // Without the schedule a person on the clock may switch to any open jobsite.
  "schedule-off": () => lib("sql", "update companies set schedule_enforced = false;"),
  // The office removes Tom's shift while the phone has no connection: his start waits on
  // the phone, then the server refuses it (schedule-refused.yaml).
  "tom-shift-gone": () =>
    lib(
      "sql",
      `delete from shifts a using users u, companies c
       where ${today(PEOPLE.TOM)} and a.locked_at is null;`,
    ),
  // One invoice issued as the office issues it and never emailed, for the admin's
  // Invoices tab: the list's newest row, marked Not sent (suite.sh's admin-invoices).
  "invoice-issued": () =>
    lib(
      "sql",
      `with i as (
         insert into invoices (company_id, customer_id, job_id, currency, tax_cents)
         select j.company_id, j.customer_id, j.id, 'USD', 3640 from jobs j
         where j.name = 'Harbor View unit 4B'
         returning id, company_id)
       insert into invoice_line_items (company_id, invoice_id, currency, position,
                                       description, quantity, unit, unit_price_cents,
                                       amount_cents)
       select company_id, id, 'USD', 1, 'Interior repaint', 8, 'h', 6500, 52000 from i;
       update invoices set issued_at = now(),
              issued_by_user_id = (select id from users where email = '${PEOPLE.OFFICE}')
       where issued_at is null;`,
    ),
};

// The proxy the phone talks to. Cut off, it refuses connections, as a server that is not
// there does; the API behind it keeps running.
const sockets = new Set();
let server = null;
function apiBack() {
  if (server) return Promise.resolve();
  server = net.createServer((c) => {
    const up = net.connect(apiPort, "127.0.0.1");
    sockets.add(c).add(up);
    c.pipe(up).pipe(c);
    const end = () => {
      c.destroy();
      up.destroy();
      sockets.delete(c);
      sockets.delete(up);
    };
    c.on("error", end).on("close", end);
    up.on("error", end).on("close", end);
  });
  return new Promise((ok, fail) =>
    server.once("error", fail).listen(phonePort, "127.0.0.1", ok),
  );
}
function apiCut() {
  if (!server) return Promise.resolve();
  const s = server;
  server = null;
  for (const x of sockets) x.destroy();
  sockets.clear();
  return new Promise((ok) => s.close(() => ok()));
}
// The API, `next dev` as lib.sh's api_up runs it, owned here in a process group of its own:
// stopped whole, as killing only the process on its port leaves `next dev`'s parent to start
// another on it. Started, it must say the mode asked for (status.get), or the step is not
// what it claims.
const apiDir = env.TRADER_API_DIR ?? join(root, "apps/web");
const statusUrl = `http://127.0.0.1:${apiPort}/api/trpc/status.get?input=${encodeURIComponent(
  JSON.stringify({ json: { protocolVersion: 1, platform, build: 1 } }),
)}`;
let apiMode = null;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function apiStop() {
  lib("api_down");
  for (let i = 0; i < 50; i++) {
    if (lib("port_pids", String(apiPort)).trim() === "") return;
    await pause(200);
  }
}
// What the API on the port says it is in, or null: one a cell before left running is kept
// when it is in the mode asked for.
const apiState = () =>
  fetch(statusUrl, { signal: AbortSignal.timeout(120_000) })
    .then((r) => r.json())
    .then((j) => j?.result?.data?.json?.state ?? null)
    .catch(() => null);
async function apiAs(mode) {
  if (apiMode === null && (await apiState()) === mode) apiMode = mode;
  if (apiMode !== mode) {
    await apiStop();
    const log = openSync(join(tmpdir(), `trader-e2e-api-${apiPort}.log`), "w");
    // It outlives this cell, for the next to keep (apiState).
    spawn(
      join(apiDir, "node_modules/.bin/next"),
      ["dev", "--webpack", "-H", "127.0.0.1", "-p", String(apiPort)],
      {
        cwd: apiDir,
        detached: true,
        stdio: ["ignore", log, log],
        env: {
          ...env,
          POSTGRES_DB: db,
          DATABASE_URL: "",
          TRADER_DEV_IDENTITY: "enabled",
          // No key of Google's: the sweep asks Google nothing, whatever `.env` holds.
          GOOGLE_MAPS_KEY: "",
          ...(mode === "paused" ? { TRADER_SYNC_MODE: "paused" } : {}),
        },
      },
    ).unref();
    let state = null;
    // Its first request compiles the route; the phone's own deadline is 25 s (src/api.ts).
    for (let i = 0; i < 90 && state === null; i++) {
      await pause(1000);
      state = await apiState();
    }
    if (state !== mode)
      throw new Error(`the API answers ${state ?? "nothing"} where ${mode} was asked`);
    apiMode = mode;
  }
  await apiBack();
}
async function before(what) {
  for (const w of (what ?? "").split(" ").filter(Boolean)) {
    if (w === "api-cut") await apiCut();
    else if (w === "api-back") await apiBack();
    else if (w === "api-paused") await apiAs("paused");
    else FIXTURES[w]();
  }
}

// The record, written whole after each flow: a temporary file, then a rename.
const recordFile = join(cellDir, "cell.json");
let record = existsSync(recordFile) ? JSON.parse(readFileSync(recordFile, "utf8")) : null;
const fresh = () => ({
  platform,
  profile,
  text,
  lang,
  density: 1,
  tree,
  fingerprint,
  flows: {},
});
const save = () => {
  const totals = Object.values(record.flows);
  record.screens = totals.reduce((s, f) => s + (f.screens ?? 0), 0);
  record.seconds = totals.reduce((s, f) => s + (f.seconds ?? 0), 0);
  writeFileSync(`${recordFile}.tmp`, `${JSON.stringify(record, null, 2)}\n`);
  renameSync(`${recordFile}.tmp`, recordFile);
};
const todo = nextFlows(
  record,
  plan.flows.map((f) => f.name),
  tree,
);
if (todo.restart) {
  for (const f of readdirSync(cellDir)) rmSync(join(cellDir, f), { recursive: true });
  record = fresh();
} else record ??= fresh();
// A batch's steps (MATRIX_STEPS, affected.sh): the flows that hold them.
const asked = (env.MATRIX_STEPS ?? "all").split(/\s+/).filter(Boolean);
if (!asked.includes("all"))
  todo.flows = todo.flows.filter((name) =>
    plan.flows.find((f) => f.name === name).steps.some((s) => asked.includes(s.step)),
  );
if (todo.flows.length === 0) {
  console.log(`${cell}: done already, ${record.screens} screens`);
  process.exit(0);
}

const cli = cliDriver({ platform, device, maestro, lang, people: PEOPLE, env });
const driver =
  platform === "ios" && env.SWEEP_DRIVER === "mcp"
    ? mcpDriver({ device, lang, people: PEOPLE, env })
    : cli;
record.density = driver.density();
const calls = join(cellDir, "calls.tsv");
const timed = async (what, fn) => {
  const t0 = Date.now();
  try {
    return await fn();
  } finally {
    writeFileSync(calls, `${what}\t${((Date.now() - t0) / 1000).toFixed(1)}\n`, {
      flag: "a",
    });
  }
};

// The phone's state, as the runner knows it: what the flows' variables say. `answered` is
// who last said "Not now" to the key: the app keeps that one person, and offers it again to
// anyone else who signs in (src/biometric-rules.ts).
const phone = { started: false, answered: null, signedIn: false, sheet: "none" };
// The app cleared and started on sign-in, twice at most: Maestro's driver can drop as it
// starts beside another simulator's. A Spanish cell's start signs Omar in, so a database and
// the API come first.
async function start() {
  lib("db_reset");
  await apiAs("normal");
  let r;
  for (let tries = 0; tries < 2 && !r?.ok; tries++) {
    r = await timed("00-start", () =>
      driver.flow(join(sweep, "00-start.yaml"), { SHEET: "none" }, "fresh"),
    );
    writeFileSync(join(cellDir, "00-start.log"), r.log);
  }
  if (!r.ok)
    throw new Error(`${cell}: 00-start failed (${join(cellDir, "00-start.log")})`);
  phone.started = true;
  phone.answered = lang === "es" ? "OMAR" : null;
  phone.signedIn = false;
  phone.sheet = "none";
}
const vars = (extra) => ({
  SHEET: phone.sheet,
  CLOSE: plan.sheets[phone.sheet] ?? "none",
  KEPT: driver.kept,
  SIGNED_IN: phone.signedIn ? "yes" : "no",
  ...extra,
});
const offer = (who) => (who && phone.answered !== who ? "yes" : "no");

// Above the default text: dragged toward the foot, a stop kept each time the tree changes,
// eleven at most, then back to the top if it moved.
async function stops(base) {
  // Where a sheet scrolls, from its tree at the top: its head and foot stand still.
  const within = middleOf(join(cellDir, `${base}.json`));
  // A drag that did not run leaves the screen as it was, which reads as its foot: said.
  const scroll = async (again) => {
    const r = await timed(`${base}-scroll`, () =>
      driver.scroll(phone.sheet, again, within),
    );
    if (r?.ok === false) throw new Error(`the drag did not run\n${r.log}`);
  };
  let n = 2;
  for (; n <= 12; n++) {
    await scroll(false);
    const at = join(cellDir, `${base}-${n}`);
    await timed(`${base}-${n}-look`, () => driver.look(at));
    const prev = join(cellDir, n === 2 ? base : `${base}-${n - 1}`);
    // A drag can be lost, or start on something that keeps it: one more from another height
    // before the page is taken to have ended.
    if (sameShape(`${at}.json`, `${prev}.json`)) {
      await scroll(true);
      await timed(`${base}-${n}-look`, () => driver.look(at));
    }
    if (sameShape(`${at}.json`, `${prev}.json`)) {
      rmSync(`${at}.png`, { force: true });
      rmSync(`${at}.json`, { force: true });
      break;
    }
  }
  if (n > 2) await timed(`${base}-top`, () => driver.top(phone.sheet, within));
  return Math.min(n, 13) - 2;
}

async function runFlow(flow) {
  const began = Date.now();
  for (const f of readdirSync(cellDir))
    if (flow.steps.some((s) => f.startsWith(`${s.step}.`) || f.startsWith(`${s.step}-`)))
      rmSync(join(cellDir, f));
  let screens = 0;
  let failed = null;
  // A reset, a fixture or a drag that fails is the flow's failure, with its reason kept.
  const setup = async (what, fn) => {
    try {
      await fn();
      return true;
    } catch (error) {
      mkdirSync(join(cellDir, "failures"), { recursive: true });
      writeFileSync(
        join(
          cellDir,
          "failures",
          `${new Date().toISOString().replace(/[:.]/g, "")}-${what}.log`,
        ),
        String(error.message ?? error),
      );
      failed = what;
      return false;
    }
  };
  const ready = await setup(`${flow.name}-setup`, async () => {
    lib("db_reset");
    for (const f of flow.fixture) FIXTURES[f]();
    await apiAs("normal");
  });
  if (!ready) return { failed, screens, span: [began, Date.now()] };
  for (const [i, s] of flow.steps.entries()) {
    if (!(await setup(`${s.step}-before`, () => before(s.before)))) break;
    const first = i === 0;
    const who = (first && flow.opening?.address) || s.signsIn;
    const flowVars = vars({
      OFFER: offer(first && flow.opening ? flow.opening.address : s.signsIn),
      ADDRESS: first && flow.opening ? PEOPLE[flow.opening.address] : "none",
      LANDS_ON: first && flow.opening ? flow.opening.lands : "today",
    });
    const files = [
      ...(first ? [join(sweep, "opening.yaml")] : []),
      join(sweep, `${s.step}.yaml`),
    ];
    const r = await timed(s.step, () => driver.steps(files, flowVars));
    writeFileSync(join(cellDir, `${s.step}.log`), r.log);
    if (!r.ok) {
      driver.picture(join(cellDir, `${s.step}.failed.png`));
      // Kept apart for a person to read: the retry clears the flow's own files.
      const kept = join(cellDir, "failures");
      mkdirSync(kept, { recursive: true });
      const at = `${new Date().toISOString().replace(/[:.]/g, "")}-${s.step}`;
      copyFileSync(join(cellDir, `${s.step}.failed.png`), join(kept, `${at}.png`));
      writeFileSync(join(kept, `${at}.log`), r.log);
      failed = s.step;
      break;
    }
    if (first) phone.signedIn = Boolean(flow.opening);
    if (who) phone.answered = who;
    if (s.signsIn) phone.signedIn = true;
    if (s.step === "26-sign-in-refused") phone.signedIn = false;
    phone.sheet = s.leaves ?? "none";
    await timed(`${s.step}-look`, () => driver.look(join(cellDir, s.step)));
    screens += 1;
    const below = async () => {
      if (text !== "default") screens += await stops(s.step);
    };
    if (!(await setup(`${s.step}-scroll`, below))) break;
  }
  return { failed, screens, span: [began, Date.now()] };
}
let rc = 0;
const cleanup = async () => {
  await apiCut();
  await driver.close?.();
};
process.on("SIGTERM", () => cleanup().then(() => process.exit(143)));
process.on("SIGINT", () => cleanup().then(() => process.exit(130)));
try {
  lib("tpl_build", fingerprint, SHARED);
  for (const name of todo.flows) {
    const flow = plan.flows.find((f) => f.name === name);
    const was = record.flows[name] ?? { tries: 0, spans: [] };
    let tries = 0;
    let result;
    do {
      if (!phone.started || tries > 0) await start();
      tries += 1;
      result = await runFlow(flow);
      was.spans.push(result.span);
      if (result.failed) phone.started = false;
    } while (result.failed && tries < 2);
    if (!result.failed)
      for (const f of readdirSync(cellDir))
        if (f.endsWith(".failed.png") && flow.steps.some((s) => f.startsWith(s.step)))
          rmSync(join(cellDir, f));
    record.flows[name] = {
      state: result.failed ? "failed" : "done",
      failedAt: result.failed ?? undefined,
      screens: result.screens,
      tries: was.tries + tries,
      seconds: Math.round(was.spans.reduce((s, [a, b]) => s + (b - a), 0) / 1000),
      spans: was.spans,
    };
    record.tree = tree;
    save();
    console.log(
      `${cell}: ${name} ${record.flows[name].state}, ${result.screens} screens, ${record.flows[name].seconds} s, ${tries} tries`,
    );
    if (result.failed) rc = 1;
  }
} catch (error) {
  console.error(String(error.message ?? error));
  rc = 1;
} finally {
  await cleanup();
}
const states = plan.flows.map((f) => record.flows[f.name]?.state ?? "not run");
console.log(
  `${cell}: ${record.screens} screens, flows ${states.join(" ")}, ${record.seconds} s`,
);
process.exit(rc || (states.every((s) => s === "done") ? 0 : 1));
