// The sweep's rules on a cell's record (<cell>/cell.json), pure, for phone.mjs, verdict.mjs
// and their tests (record.test.mjs).
import { readFileSync } from "node:fs";

// What a cell has left to run, from its record. A done cell (every flow done) has nothing;
// an unfinished cell on the same tree goes on from its flows not done; an unfinished cell of
// another tree starts over, so every cell's record names one tree.
export function nextFlows(record, names, tree) {
  if (!record) return { restart: false, flows: names };
  const done = (n) => record.flows?.[n]?.state === "done";
  if (names.every(done)) return { restart: false, flows: [] };
  if (record.tree !== tree) return { restart: true, flows: names };
  return { restart: false, flows: names.filter((n) => !done(n)) };
}

// A Maestro tree's shape: where the app's own nodes are (its ids, and the boxes of its
// words, not the words, as a clock's second ticking is no change). Another app's window is
// left out (Android's status bar and keyboard, under a package's own ids): Android puts the
// status bar in one tree and not the next, and with it a page that never moves looks moved,
// so its scroll stops run to their cap.
export function shape(raw) {
  const out = [];
  const walk = (n, foreign) => {
    const id = n.attributes?.["resource-id"] ?? "";
    const pkg = /^([\w.]+):id\//.exec(id)?.[1];
    const away =
      foreign || (pkg !== undefined && pkg !== "app.jpteq.trader" && pkg !== "android");
    const words = (n.attributes?.text ?? "") !== "";
    if (!away && (id !== "" || words))
      out.push(`${words ? "" : id}@${n.attributes?.bounds ?? ""}`);
    for (const c of n.children ?? []) walk(c, away);
  };
  walk(raw, false);
  return out.join("|");
}
export function sameShape(a, b) {
  try {
    return (
      shape(JSON.parse(readFileSync(a, "utf8"))) ===
      shape(JSON.parse(readFileSync(b, "utf8")))
    );
  } catch {
    return false;
  }
}

// The time spans a run's cells ran in, joined where they overlap: the run's wall time, with
// no pause counted.
export function unionSeconds(spans) {
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let cur = null;
  for (const [a, b] of sorted) {
    if (cur && a <= cur[1]) cur[1] = Math.max(cur[1], b);
    else {
      if (cur) total += cur[1] - cur[0];
      cur = [a, b];
    }
  }
  if (cur) total += cur[1] - cur[0];
  return Math.round(total / 1000);
}

// Whether a cell is whole: every flow done on one tree, and every screen of its manifest
// with a tree. `files` are the cell folder's names; `steps` the screens it must hold.
export function whole(record, flowNames, steps, files) {
  const missing = steps.filter((s) => !files.includes(`${s}.json`));
  const notDone = flowNames.filter((n) => record?.flows?.[n]?.state !== "done");
  return { whole: missing.length === 0 && notDone.length === 0, missing, notDone };
}

// The scroll stops' drags, as [from, to] in percent of the screen's height, at its middle:
// half the screen a drag (60% in a sheet, from near its foot, as a drag that starts on the
// dimmed screen behind is a tap that closes it); the second height for a drag that started
// on a read-only field and moved nothing; back to the top from two heights for the same.
export function drag(sheet, again = false) {
  if (sheet === "none") return again ? [40, 8] : [58, 8];
  return again ? [75, 25] : [90, 30];
}
export function toTop(sheet) {
  return sheet === "none"
    ? [...Array(3).fill([40, 90]), ...Array(3).fill([25, 85])]
    : Array(10).fill([80, 97]);
}
// One of those drags as a flow's command, for the iPhone's two drivers.
export const swipe = ([from, to], ms) =>
  `- swipe:\n    start: 50%, ${from}%\n    end: 50%, ${to}%\n    duration: ${ms}\n`;
