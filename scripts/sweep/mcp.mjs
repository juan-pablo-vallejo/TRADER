// The sweep's iPhone driver on `maestro mcp` (phone.mjs, SWEEP_DRIVER=mcp): one Maestro
// process for the cell, over stdio, whose session keeps its XCTest runner for the life of
// the process, so a flow or a tree does not start Maestro again. Its `run` tool runs the
// flows, `inspect_screen` gives the trees, which adapt() turns back into the shape
// `maestro hierarchy` prints, the one check.mjs's fromMaestro reads.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clearTimeout, setTimeout } from "node:timers";

const LIMIT_MS = 600_000;

// inspect_screen's tree as `maestro hierarchy`'s: its short keys (`b`, `txt`, `rid`,
// `a11y`, `hint`, `val`, children `c`) back to the attributes, the flags it leaves out at
// their defaults. It has already dropped each node of no width or no height, its children
// taking its place: check.mjs reads such a node as hidden, and no box as an outer one.
export function adapt(answer) {
  const node = (e) => ({
    attributes: {
      accessibilityText: e.a11y ?? "",
      title: "",
      value: e.val ?? "",
      text: e.txt ?? "",
      hintText: e.hint ?? "",
      "resource-id": e.rid ?? "",
      bounds: e.b ?? "[0,0][0,0]",
      enabled: String(e.enabled ?? true),
      focused: String(e.focused ?? false),
      selected: String(e.selected ?? false),
      checked: String(e.checked ?? false),
    },
    children: (e.c ?? []).map(node),
  });
  const elements = answer.elements ?? [];
  return {
    attributes: { "resource-id": "", bounds: "[0,0][0,0]" },
    children: elements.map(node),
  };
}

// A JSON-RPC client over the process's stdin and stdout, a message a line.
function client(env) {
  const child = spawn("maestro", ["mcp", "--no-viewer"], {
    stdio: ["pipe", "pipe", "ignore"],
    env: { ...env, MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED: "true" },
  });
  const waiting = new Map();
  let buffer = "";
  let id = 0;
  child.stdout.on("data", (d) => {
    buffer += d;
    let i;
    while ((i = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, i).trim();
      buffer = buffer.slice(i + 1);
      if (!line.startsWith("{")) continue;
      const m = JSON.parse(line);
      if (m.id !== undefined && waiting.has(m.id)) {
        waiting.get(m.id)(m);
        waiting.delete(m.id);
      }
    }
  });
  child.on("exit", () => {
    for (const ok of waiting.values()) ok({ error: { message: "maestro mcp exited" } });
    waiting.clear();
  });
  const send = (m) => child.stdin.write(`${JSON.stringify(m)}\n`);
  const request = (method, params) =>
    new Promise((ok) => {
      const n = ++id;
      const timer = setTimeout(() => {
        waiting.delete(n);
        ok({ error: { message: `no answer in ${LIMIT_MS / 1000} s` } });
      }, LIMIT_MS);
      waiting.set(n, (m) => {
        clearTimeout(timer);
        ok(m);
      });
      send({ jsonrpc: "2.0", id: n, method, params });
    });
  const ready = request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "trader-sweep", version: "1" },
  }).then(() => send({ jsonrpc: "2.0", method: "notifications/initialized" }));
  return {
    async tool(name, args) {
      await ready;
      const m = await request("tools/call", { name, arguments: args });
      const text = m.result?.content?.map((c) => c.text ?? "").join("\n") ?? "";
      return { error: m.error?.message ?? (m.result?.isError ? text : null), text };
    },
    close() {
      child.kill();
    },
  };
}

export function mcpDriver({ device, lang, people, env }) {
  // One session at a time, made on the first call after a fresh start.
  let mcp = null;
  let warm = null;
  // A session's XCTest runner (an `xcodebuild test-without-building` for this simulator)
  // outlives the session that started it, and two runners on one simulator make each call
  // find the device unreachable: stopped before a session is made and when one closes.
  const runners = () =>
    spawnSync("pkill", ["-f", `xcodebuild test-without-building.*id=${device}`]);
  const end = () => {
    mcp?.close();
    mcp = null;
    runners();
  };
  const session = () => {
    if (!mcp) {
      runners();
      mcp = client(env);
      // The session's driver is installed on its first call, and a `run` that comes
      // first finds no device ("Device became unreachable during viewHierarchy"): a tree
      // is asked for first, which waits for it.
      warm = mcp.tool("inspect_screen", { device_id: device });
    }
    return mcp;
  };
  const gen = mkdtempSync(join(tmpdir(), "trader-sweep-"));
  let n = 0;
  const metro = env.TRADER_METRO_PORT ?? "8081";
  const base = {
    LANG: lang,
    ...people,
    LAUNCH: "maestro",
    LOCATION: "allow",
    IOS_LOCATION: "inuse",
    METRO: metro,
    EMAIL: people.LUIS,
  };
  // A flow's answer: `files` give JSON with each flow's outcome; an error says why.
  const outcome = (r) => {
    if (r.error) return { ok: false, log: r.error };
    try {
      const j = JSON.parse(r.text);
      const failed =
        j.success === false ||
        (Array.isArray(j.results) &&
          j.results.some((f) => f.success === false || f.error));
      return { ok: !failed, log: r.text };
    } catch {
      return { ok: !/fail|error/i.test(r.text), log: r.text };
    }
  };
  const runFiles = async (files, vars) => {
    session();
    await warm;
    const args = {
      device_id: device,
      files,
      env: Object.fromEntries(
        Object.entries({ ...base, ...vars }).map(([k, v]) => [k, String(v)]),
      ),
    };
    return again(() => mcp.tool("run", args));
  };
  // A session whose driver dropped answers every call after with "Device became
  // unreachable": a new session, and the call once more.
  const again = async (call) => {
    let r = outcome(await call());
    if (!r.ok && /became unreachable/.test(r.log)) {
      end();
      session();
      await warm;
      r = outcome(await call());
    }
    return r;
  };
  const inline = async (yaml) => {
    session();
    await warm;
    return again(() => mcp.tool("run", { device_id: device, yaml }));
  };
  const picture = (path) =>
    spawnSync("xcrun", ["simctl", "io", device, "screenshot", path], { stdio: "ignore" });
  return {
    // One session for the cell: the app is never put in the background between two runs,
    // and a sheet left open stays open.
    kept: "yes",
    async flow(file, vars, start = "resume") {
      if (start === "fresh") {
        // run.sh's own, for a fresh start: a place to be, and the location granted.
        spawnSync("xcrun", ["simctl", "location", device, "set", "41.8240,-71.4128"]);
        spawnSync("xcrun", [
          "simctl",
          "privacy",
          device,
          "grant",
          "location",
          "app.jpteq.trader",
        ]);
      }
      return runFiles([file], vars);
    },
    steps(files, vars) {
      n += 1;
      const wrapper = join(gen, `call-${n}.yaml`);
      writeFileSync(
        wrapper,
        [
          "appId: app.jpteq.trader",
          "---",
          ...files.flatMap((f) => ["- runFlow:", `    file: ${f}`]),
          "",
        ].join("\n"),
      );
      return runFiles([wrapper], vars);
    },
    picture,
    async look(at) {
      picture(`${at}.png`);
      session();
      await warm;
      const r = await mcp.tool("inspect_screen", { device_id: device });
      if (r.error) return;
      writeFileSync(`${at}.json`, JSON.stringify(adapt(JSON.parse(r.text))));
      // SWEEP_COMPARE=1: `maestro hierarchy`'s tree of the same screen beside it, as
      // <step>.cli, for compare.mjs (the adapter's faults against the command line's).
      if (env.SWEEP_COMPARE === "1") {
        const cli = spawnSync(
          "maestro",
          ["--device", device, "hierarchy", "--no-reinstall-driver"],
          {
            encoding: "utf8",
            env: { ...env, MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED: "true" },
          },
        );
        writeFileSync(`${at}.cli`, cli.stdout);
      }
    },
    // scroll.yaml's and scroll-top.yaml's drags, inline.
    async scroll(sheet) {
      const [y0, y1] = sheet === "none" ? [55, 15] : [88, 40];
      await inline(
        `appId: app.jpteq.trader\n---\n- swipe:\n    start: 50%, ${y0}%\n    end: 50%, ${y1}%\n    duration: 800\n`,
      );
    },
    async top(sheet) {
      const [y0, y1, times] = sheet === "none" ? [40, 90, 6] : [80, 97, 10];
      await inline(
        `appId: app.jpteq.trader\n---\n- repeat:\n    times: ${times}\n    commands:\n      - swipe:\n          start: 50%, ${y0}%\n          end: 50%, ${y1}%\n          duration: 300\n`,
      );
    },
    density: () => 1,
    close: end,
  };
}
