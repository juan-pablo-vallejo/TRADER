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

// A Maestro tree's shape, its words aside: a clock's second ticking is no change.
export function shape(raw) {
  const walk = (n) => [
    n.attributes?.["resource-id"] ?? "",
    n.attributes?.bounds ?? "",
    (n.children ?? []).map(walk),
  ];
  return JSON.stringify(walk(raw));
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
