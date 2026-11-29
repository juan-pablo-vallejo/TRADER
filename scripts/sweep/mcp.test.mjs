// mcp.mjs's adapter: inspect_screen's tree read by check.mjs as `maestro hierarchy`'s.
//   node --test scripts/sweep/*.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { check, fromMaestro } from "./check.mjs";
import { adapt } from "./mcp.mjs";

// The same screen both ways: a band, a cut word, and a button of no name.
const hierarchy = {
  attributes: { "resource-id": "", bounds: "[0,0][0,0]" },
  children: [
    {
      attributes: {
        "resource-id": "",
        bounds: "[0,0][402,874]",
        accessibilityText: "TRADER",
      },
      children: [
        {
          attributes: { "resource-id": "band", bounds: "[0,0][402,120]", text: "Today" },
          children: [],
        },
        {
          attributes: {
            "resource-id": "note-broken",
            bounds: "[16,200][386,240]",
            text: "Gate",
          },
          children: [],
        },
        {
          attributes: { "resource-id": "", bounds: "[16,300][40,324]", hintText: "" },
          children: [],
        },
      ],
    },
  ],
};
const inspected = {
  ui_schema: { platform: "ios" },
  elements: [
    {
      b: "[0,0][402,874]",
      a11y: "TRADER",
      c: [
        { b: "[0,0][402,120]", rid: "band", txt: "Today" },
        { b: "[16,200][386,240]", rid: "note-broken", txt: "Gate" },
        { b: "[16,300][40,324]" },
      ],
    },
  ],
};

test("the adapter gives check.mjs the faults `maestro hierarchy`'s tree gives", () => {
  const a = check(fromMaestro(hierarchy, "ios", 1)).map((f) => f.what);
  const b = check(fromMaestro(adapt(inspected), "ios", 1)).map((f) => f.what);
  assert.ok(a.length > 0);
  assert.deepEqual(b, a);
});

test("the adapter keeps the attributes check.mjs reads on iOS", () => {
  const node = adapt({
    elements: [{ b: "[1,2][3,4]", rid: "x", txt: "t", a11y: "a", hint: "h" }],
  }).children[0].attributes;
  assert.deepEqual(
    [node.bounds, node["resource-id"], node.text, node.accessibilityText, node.hintText],
    ["[1,2][3,4]", "x", "t", "a", "h"],
  );
});
