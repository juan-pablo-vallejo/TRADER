// The iPhone driver's trees against the command line's (mcp.mjs, SWEEP_COMPARE=1): for each
// screen of a cell, check.mjs's faults on the adapter's tree (<step>.json) and on
// `maestro hierarchy`'s (<step>.cli), the times in them masked, as the two were read
// seconds apart.
//
//   node scripts/sweep/compare.mjs <cell folder>...
//
// One line a screen that differs, then "<cell>: <n> screens, <same> the same, <faults>
// faults"; exit 1 when any screen differs.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { Console } from "node:console";

import { check, fromMaestro } from "./check.mjs";

const console = new Console(process.stdout, process.stderr);

const mask = (s) =>
  s.replace(/\d{1,2}:\d{2}(:\d{2})?/g, "#:#").replace(/\d+ ?(h|min)\b/g, "# $1");
const faults = (raw) =>
  check(fromMaestro(raw, "ios", 1))
    .map((f) => mask(f.what))
    .sort();

let differ = 0;
for (const dir of process.argv.slice(2)) {
  let screens = 0;
  let same = 0;
  let total = 0;
  for (const f of readdirSync(dir)
    .filter((f) => f.endsWith(".cli"))
    .sort()) {
    const base = f.replace(/\.cli$/, "");
    if (!existsSync(join(dir, `${base}.json`))) continue;
    let a;
    let b;
    try {
      a = faults(JSON.parse(readFileSync(join(dir, `${base}.json`), "utf8")));
      b = faults(JSON.parse(readFileSync(join(dir, f), "utf8")));
    } catch (error) {
      console.log(`${base}: unreadable (${error.message})`);
      differ += 1;
      continue;
    }
    screens += 1;
    total += a.length;
    if (JSON.stringify(a) === JSON.stringify(b)) same += 1;
    else {
      differ += 1;
      console.log(
        `${base}: adapter ${JSON.stringify(a)} | hierarchy ${JSON.stringify(b)}`,
      );
    }
  }
  console.log(
    `${dir.split("/").filter(Boolean).at(-1)}: ${screens} screens, ${same} the same, ${total} faults`,
  );
}
process.exit(differ ? 1 : 0);
