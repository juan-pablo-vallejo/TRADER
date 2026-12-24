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
