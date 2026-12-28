// check.mjs's rule for a word on two lines.
//   node --test scripts/sweep/*.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { check, fromMaestro } from "./check.mjs";

// A phone's screen that draws one text, which the app has marked as broken inside a word.
const drawn = (text) => ({
  attributes: { "resource-id": "", bounds: "[0,0][402,874]" },
  children: [
    {
      attributes: { "resource-id": "text-broken", bounds: "[16,200][386,400]", text },
      children: [],
    },
  ],
});
const faults = (text) => check(fromMaestro(drawn(text), "ios", 1)).map((f) => f.what);

test("a word on two lines is a fault", () => {
  assert.deepEqual(faults("Restablecimiento"), [
    'broken inside a word: "Restablecimiento"',
  ]);
  assert.deepEqual(faults("Restablecimiento de a@b.co"), [
    'broken inside a word: "Restablecimiento de a@b.co"',
  ]);
});

test("an address longer than the line is cut where the line ends, and is no fault", () => {
  assert.deepEqual(faults("Enviar un código a omar.haddad@demo.invalid"), []);
  assert.deepEqual(faults("We emailed it to luis.herrera@demo.invalid."), []);
});

// Words a page has under what does not move: the phone draws only the part over the foot,
// and an iPhone's tree still says where the rest would stand.
test("words that scroll under a foot or a sheet's head are no fault, elsewhere they are", () => {
  const at = (id, y, text) => ({
    attributes: { "resource-id": id, bounds: `[16,${y}][386,${y + 24}]`, text },
    children: [],
  });
  const page = (foot) => ({
    attributes: { "resource-id": "", bounds: "[0,0][402,874]" },
    children: [
      at("", 700, "Marcus Bell"),
      {
        attributes: { "resource-id": foot, bounds: "[0,690][402,791]" },
        children: [at("", 704, "Add a shift today")],
      },
    ],
  });
  const found = (foot) => check(fromMaestro(page(foot), "ios", 1)).map((f) => f.what);
  assert.deepEqual(found("foot"), []);
  assert.deepEqual(found("sheet-head"), []);
  assert.deepEqual(found(""), ['overlapping: "Marcus Bell" and "Add a shift today"']);
});
