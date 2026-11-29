// The sweep's record rules (record.mjs): what a stopped run goes on with, and its wall time.
//   node --test scripts/sweep/
import assert from "node:assert/strict";
import { test } from "node:test";

import { nextFlows, unionSeconds, whole } from "./record.mjs";

const names = ["look", "clock", "admin"];
const rec = (tree, states) => ({
  tree,
  flows: Object.fromEntries(Object.entries(states).map(([k, v]) => [k, { state: v }])),
});

test("a cell with no record runs every flow", () => {
  assert.deepEqual(nextFlows(null, names, "t1"), { restart: false, flows: names });
});

test("a done cell runs nothing, whatever tree it was done on", () => {
  const r = rec("t0", { look: "done", clock: "done", admin: "done" });
  assert.deepEqual(nextFlows(r, names, "t1"), { restart: false, flows: [] });
});

test("an unfinished cell on the same tree goes on from its flows not done", () => {
  const r = rec("t1", { look: "done", clock: "failed" });
  assert.deepEqual(nextFlows(r, names, "t1"), {
    restart: false,
    flows: ["clock", "admin"],
  });
});

test("an unfinished cell of another tree starts over", () => {
  const r = rec("t0", { look: "done" });
  assert.deepEqual(nextFlows(r, names, "t1"), { restart: true, flows: names });
});

test("the wall time joins overlapping spans and leaves out a pause", () => {
  // Two lanes side by side for 60 s, then a 10-minute pause, then 30 s more.
  const spans = [
    [0, 60_000],
    [10_000, 50_000],
    [660_000, 690_000],
  ];
  assert.equal(unionSeconds(spans), 90);
  assert.equal(unionSeconds([]), 0);
});

test("a cell is whole when every flow is done and every screen has a tree", () => {
  const r = rec("t1", { look: "done", clock: "done", admin: "done" });
  assert.equal(whole(r, names, ["01-a", "02-b"], ["01-a.json", "02-b.json"]).whole, true);
  const missing = whole(r, names, ["01-a", "02-b"], ["01-a.json"]);
  assert.deepEqual([missing.whole, missing.missing], [false, ["02-b"]]);
  const notDone = whole(rec("t1", { look: "done" }), names, [], []);
  assert.deepEqual(notDone.notDone, ["clock", "admin"]);
});
