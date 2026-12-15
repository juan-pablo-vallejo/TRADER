// Which rows of a list fade in (fresh-rows.ts): only those the person's own act just
// brought, never on a first paint, a filter change or a read that returns the same rows.
import { describe, expect, it } from "vitest";

import { FRESH_WINDOW, freshKeys } from "../src/app/fresh-rows";

const NOW = 1_000_000;
const JUST = NOW - 500;

describe("which rows are new", () => {
  it("fades nothing on a list's first paint", () => {
    expect(freshKeys(null, ["a", "b"], JUST, NOW)).toEqual([]);
  });

  it("fades the row a write just added", () => {
    expect(freshKeys(["a", "b"], ["a", "b", "c"], JUST, NOW)).toEqual(["c"]);
  });

  it("fades the first row of a list that was drawn empty", () => {
    expect(freshKeys([], ["a"], JUST, NOW)).toEqual(["a"]);
  });

  it("fades nothing when a read returns the same rows, in any order", () => {
    expect(freshKeys(["a", "b"], ["b", "a"], JUST, NOW)).toEqual([]);
  });

  it("fades nothing when rows arrive with no write of the person's behind them: a filter", () => {
    expect(freshKeys(["a"], ["a", "b", "c"], null, NOW)).toEqual([]);
  });

  it("fades nothing when the last write is older than the window", () => {
    expect(freshKeys(["a"], ["a", "b"], NOW - FRESH_WINDOW - 1, NOW)).toEqual([]);
    expect(freshKeys(["a"], ["a", "b"], NOW - FRESH_WINDOW, NOW)).toEqual(["b"]);
  });

  it("fades nothing for rows removed or kept", () => {
    expect(freshKeys(["a", "b", "c"], ["a"], JUST, NOW)).toEqual([]);
  });
});
