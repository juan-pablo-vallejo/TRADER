// Which columns of a list the record's panel beside it leaves in sight (beside.ts).
import { describe, expect, it } from "vitest";

import { firstCovered } from "../src/app/beside";

describe("the columns beside a record's panel", () => {
  const ends = [300, 460, 620, 900, 1216];

  it("are left out from the first that the panel would cover or cut", () => {
    expect(firstCovered(ends, 768)).toBe(3);
    expect(firstCovered(ends, 600)).toBe(2);
  });

  it("stay when they end where the panel starts, or before it", () => {
    expect(firstCovered(ends, 620)).toBe(3);
    expect(firstCovered(ends, 1280)).toBe(5);
  });

  it("always keep the first, which names the row", () => {
    expect(firstCovered(ends, 200)).toBe(1);
  });
});
