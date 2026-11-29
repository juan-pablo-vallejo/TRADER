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

test("a tree's shape leaves out another app's window and the words", async () => {
  const { shape } = await import("./record.mjs");
  const node = (id, bounds, text = "", children = []) => ({
    attributes: { "resource-id": id, bounds, text },
    children,
  });
  const page = (y, bar) =>
    node("", "[0,0][720,1612]", "", [
      ...(bar ? [node("com.android.systemui:id/clock", "[0,0][100,40]", "8:57")] : []),
      node("crew", `[0,${y}][720,1500]`),
      node("", `[10,${y + 10}][200,${y + 40}]`, bar ? "8:57" : "8:58"),
    ]);
  assert.equal(shape(page(100, true)), shape(page(100, false)));
  assert.notEqual(shape(page(100, false)), shape(page(60, false)));
});
