// The week's days beside the panel of a day in Hours or a shift in Schedule: which stand
// between the names and the panel, and in what order (column-order.ts).
import { describe, expect, it } from "vitest";

import { daysBeside, daysInOrder } from "../src/app/column-order";

const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

describe("how many days stand beside the panel", () => {
  // The page's column is the window less 32 px at each side; the names take 128 px of it, the
  // total 76, and the days share the rest. The panel is 512 px wide.
  const at = (width: number) => daysBeside(32 + 128, width - 512, (width - 64 - 204) / 7);

  it("counts whole ones alone", () => {
    expect([1024, 1100, 1199].map(at)).toEqual([3, 3, 3]);
  });

  it("is two or three of Schedule's, whose panel covers them at every width", () => {
    const shift = (width: number, names: number) =>
      daysBeside(32 + names, width - 512, (width - 64 - names) / 7);
    expect([shift(1024, 124), shift(1200, 136), shift(1280, 136)]).toEqual([2, 3, 3]);
  });

  it("is one at the least", () => {
    expect(daysBeside(160, 200, 108)).toBe(1);
  });
});

describe("the days in the order they stand", () => {
  it("move by whole columns, and no more than the opened one needs", () => {
    expect(WEEK.map((_, n) => daysInOrder(WEEK, n, 3)[0])).toEqual([
      "mon",
      "mon",
      "mon",
      "tue",
      "wed",
      "thu",
      "fri",
    ]);
    expect(daysInOrder(WEEK, 5, 3)).toEqual([
      "thu",
      "fri",
      "sat",
      "sun",
      "mon",
      "tue",
      "wed",
    ]);
  });

  it("show the opened one among the first, whichever it is and however few fit", () => {
    for (const room of [1, 2, 3, 4])
      for (const [n, day] of WEEK.entries()) {
        const order = daysInOrder(WEEK, n, room);
        expect(order.slice(0, room)).toContain(day);
        expect([...order].sort()).toEqual([...WEEK].sort());
      }
  });

  it("are the week's own with none open, and where no panel covers them", () => {
    expect(daysInOrder(WEEK, -1, 3)).toEqual(WEEK);
    expect(daysInOrder(WEEK, 6, Infinity)).toEqual(WEEK);
  });
});
