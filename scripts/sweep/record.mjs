// The sweep's rules on a cell's record (<cell>/cell.json), pure, for phone.mjs, verdict.mjs
// and their tests (record.test.mjs).
import { readFileSync } from "node:fs";

// The flows of flows.json that are a cell's own, each with the steps that are: a step runs in
// every cell, or, where its `on` names one of the plan's lists of cells, in those alone. A
// flow left with no step is not the cell's.
export function flowsOf(plan, cell) {
  const own = (s) => s.on === undefined || plan.cells[s.on].includes(cell);
  return plan.flows
    .map((f) => ({ ...f, steps: f.steps.filter(own) }))
    .filter((f) => f.steps.length > 0);
}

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

// The part of an open sheet that scrolls, as [top, foot] in percent of the screen's height,
// from its tree: between its head and its foot, which stand still (the app's `sheet-head` and
// `foot`), or to the screen's end where it has none. Null where no sheet is in the tree. A
// page under the sheet can have a foot too: the sheet's comes after it. The screen ends where
// what holds the sheet ends: an iPhone's tree goes on below it.
export function middle(raw) {
  let screen = 0;
  let top = null;
  let foot = null;
  const walk = (n, held) => {
    const id = n.attributes?.["resource-id"] ?? "";
    const box = /\[-?\d+,(-?\d+)\]\[-?\d+,(-?\d+)\]/.exec(n.attributes?.bounds ?? "");
    const [from, to] = box ? [Number(box[1]), Number(box[2])] : [0, 0];
    if (id === "sheet-head") {
      screen = held;
      top = to;
      foot = null;
    }
    if (id === "foot") foot = from;
    for (const c of n.children ?? []) walk(c, Math.max(held, to));
  };
  walk(raw, 0);
  if (top === null) return null;
  const part = (y) => (100 * y) / screen;
  return [part(top), part(foot ?? screen)];
}
export function middleOf(file) {
  try {
    return middle(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return null;
  }
}

// The scroll stops' drags, as [from, to] in percent of the screen's height, at its middle:
// half the screen a drag on a page; the second height for a drag that moved nothing; back to
// the top from two heights for the same. In a sheet a drag starts in the part that scrolls
// (`within`, middle's): on its foot it moves nothing, and on the dimmed screen behind it is a
// tap that closes the sheet. It is as long as that part, so nothing is passed over, and never
// starts at the screen's edge, which is the phone's own. A page over the tabs has no such
// part to read, and is dragged from above its foot.
export function drag(sheet, again = false, within = null) {
  if (sheet === "none") return again ? [40, 8] : [58, 8];
  if (within === null) return again ? [52, 8] : [62, 12];
  const [top, foot] = within;
  const from = again ? (top + foot) / 2 : Math.min(foot - 3, 90);
  return [Math.round(from), Math.round(Math.max(5, from - (foot - top)))];
}
export function toTop(sheet, within = null) {
  if (sheet === "none") return [...Array(3).fill([40, 90]), ...Array(3).fill([25, 85])];
  if (within === null) return Array(10).fill([62, 90]);
  const [top, foot] = within;
  return Array(10).fill([Math.round(top + (foot - top) / 4), 90]);
}
// One of those drags as a flow's command, for the iPhone's two drivers.
export const swipe = ([from, to], ms) =>
  `- swipe:\n    start: 50%, ${from}%\n    end: 50%, ${to}%\n    duration: ${ms}\n`;
