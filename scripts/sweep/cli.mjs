// The sweep's driver on Maestro's command line (phone.mjs): a flow is one `maestro test`
// through run.sh, a tree one `maestro hierarchy`, both leaving Maestro's driver installed
// (--no-reinstall-driver); a picture is the system's own. On Android a scroll stop is a
// drag through adb, with no Maestro call; on the iPhone it is a flow of that one drag.
import { spawn, spawnSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clearTimeout, setTimeout } from "node:timers";

import { drag, swipe, toTop } from "./record.mjs";

// Ten minutes a call at most: a driver that hangs is one failed flow, not a run that never
// ends.
const LIMIT_MS = 600_000;

function run(cmd, args, { env, out } = {}) {
  return new Promise((ok) => {
    const fd = out ? openSync(out, "w") : null;
    const child = spawn(cmd, args, {
      env,
      stdio: ["ignore", fd ?? "pipe", fd ?? "pipe"],
    });
    let log = "";
    child.stdout?.on("data", (d) => (log += d));
    child.stderr?.on("data", (d) => (log += d));
    const timer = setTimeout(() => {
      log += `\n(stopped after ${LIMIT_MS / 1000} s)\n`;
      child.kill("SIGKILL");
    }, LIMIT_MS);
    child.on("close", (code) => {
      clearTimeout(timer);
      if (fd !== null) closeSync(fd);
      ok({ ok: code === 0, log });
    });
  });
}

export function cliDriver({ platform, device, maestro, lang, people, env }) {
  const adb = `${env.ANDROID_HOME ?? ""}/platform-tools/adb`;
  const gen = mkdtempSync(join(tmpdir(), "trader-sweep-"));
  let n = 0;
  const base = { LANG: lang, ...people };
  const flowEnv = (vars) =>
    Object.entries({ ...base, ...vars })
      .map(([k, v]) => `-e ${k}=${v}`)
      .join(" ");
  // A process's first call installs Maestro's driver, and the calls after it reuse it: on a
  // just-booted emulator the driver is not yet running, and a first call that does not
  // install it finds no device server ("Device server died during 'deviceInfo'").
  let installed = false;
  // A lane's own port for the iPhone's XCTest runner (SWEEP_DRIVER_PORT): the simulators
  // share this Mac's loopback, and `maestro hierarchy` and `maestro mcp` take 22087 when
  // given none, so two lanes would drive one phone. `--driver-host-port` is maestro's own
  // global option, hidden from its help (maestro-cli App.kt, tag cli-2.12.1, read
  // 2026-11-28). Kept, the port also lets the next call find the runner the last one left.
  const port = env.SWEEP_DRIVER_PORT ? ["--driver-host-port", env.SWEEP_DRIVER_PORT] : [];
  const once = (file, vars, start) =>
    run(join(maestro, "run.sh"), [platform, device, file, start, "allow", people.LUIS], {
      env: {
        ...env,
        FLOW_ENV: flowEnv(vars),
        TEST_FLAGS: installed ? "--no-reinstall-driver" : "",
        MAESTRO_FLAGS: port.join(" "),
        MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED: "true",
      },
    });
  // A driver that died mid-run ("Device server died", in Maestro's own log) fails every call
  // after it that does not install it again: a run that failed before its first command is
  // run once more, the driver installed.
  const flow = async (file, vars, start = "resume") => {
    let r = await once(file, vars, start);
    if (!r.ok && installed && !/COMPLETED|FAILED|WARNED|SKIPPED/.test(r.log)) {
      installed = false;
      r = await once(file, vars, start);
    }
    installed ||= r.ok;
    return r;
  };
  // Several step files in one run: one Maestro start, the app brought to the front first,
  // with the permissions it has (run.sh and parts/launch.yaml set them at a fresh start).
  // Left out, Maestro takes every one as allowed, location while the app is closed too, and
  // the page that asks for it never comes (44-arrival-page.yaml). Notifications are named
  // each time: on the iPhone Maestro answers their question itself, by its last launch's
  // word, and it comes whenever a worker's Today first opens.
  const steps = (files, vars) => {
    n += 1;
    const wrapper = join(gen, `call-${n}.yaml`);
    writeFileSync(
      wrapper,
      [
        "appId: app.jpteq.trader",
        "---",
        "- launchApp:",
        "    stopApp: false",
        "    permissions:",
        "      notifications: allow",
        ...files.flatMap((f) => ["- runFlow:", `    file: ${f}`]),
        "",
      ].join("\n"),
    );
    return flow(wrapper, vars);
  };
  const picture = (path) => {
    if (platform === "ios")
      spawnSync("xcrun", ["simctl", "io", device, "screenshot", path], {
        stdio: "ignore",
      });
    else {
      const fd = openSync(path, "w");
      spawnSync(adb, ["-s", device, "exec-out", "screencap", "-p"], {
        stdio: ["ignore", fd, "ignore"],
      });
      closeSync(fd);
    }
  };
  // A tree; one that comes back empty is asked for again, the driver installed.
  const tree = async (path) => {
    const ask = (reuse) =>
      run(
        "maestro",
        [
          "--device",
          device,
          ...port,
          "hierarchy",
          ...(reuse ? ["--no-reinstall-driver"] : []),
        ],
        {
          env: { ...env, MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED: "true" },
          out: path,
        },
      );
    await ask(true);
    try {
      JSON.parse(readFileSync(path, "utf8"));
    } catch {
      await ask(false);
    }
  };
  let size = null;
  const swipes = (list) => {
    if (!size) {
      const out = spawnSync(adb, ["-s", device, "shell", "wm", "size"], {
        encoding: "utf8",
      }).stdout;
      const m = /(\d+)x(\d+)\s*$/.exec(out.trim());
      size = m ? [Number(m[1]), Number(m[2])] : [1080, 2400];
    }
    const [w, h] = size;
    const cmd = list
      .map(
        ([y0, y1, ms]) =>
          `input swipe ${Math.round(w / 2)} ${Math.round((h * y0) / 100)} ${Math.round(w / 2)} ${Math.round((h * y1) / 100)} ${ms}`,
      )
      .join("; ");
    spawnSync(adb, ["-s", device, "shell", cmd], { stdio: "ignore" });
  };
  const drags = (list, ms) => {
    if (platform === "android") return swipes(list.map((points) => [...points, ms]));
    n += 1;
    const file = join(gen, `call-${n}.yaml`);
    const written = list.map((points) => swipe(points, ms)).join("");
    writeFileSync(file, `appId: app.jpteq.trader\n---\n${written}`);
    return flow(file, {});
  };
  return {
    // Whether a sheet left open is still open at the next run (close-sheets.yaml): the
    // iPhone's driver can put the app in the background between two `maestro test`s, which
    // closes a sheet, and does not always.
    kept: platform === "ios" ? "maybe" : "yes",
    flow,
    steps,
    picture,
    async look(at) {
      picture(`${at}.png`);
      await tree(`${at}.json`);
    },
    // The same drags on both; the iPhone's are written with their numbers, since Maestro
    // reads a swipe's points before it fills in a variable.
    async scroll(sheet, again, within) {
      return drags([drag(sheet, again, within)], 800);
    },
    async top(sheet, within) {
      await drags(toTop(sheet, within), 300);
    },
    density() {
      if (platform === "ios") return 1;
      const out = spawnSync(adb, ["-s", device, "shell", "wm", "density"], {
        encoding: "utf8",
      }).stdout;
      const all = [...out.matchAll(/density:\s*(\d+)/g)];
      return all.length ? Number(all.at(-1)[1]) / 160 : 1;
    },
  };
}
