import { describe, expect, it } from "vitest";

import { startsInFront } from "../src/launch";

describe("where the app starts", () => {
  it("draws at once when a person opened it", () => {
    expect(startsInFront("active")).toBe(true);
    // The phone has not said yet, or the app is on its way forward: a person is there.
    expect(startsInFront("inactive")).toBe(true);
    expect(startsInFront("unknown")).toBe(true);
    expect(startsInFront(null)).toBe(true);
  });

  it("draws nothing when the phone itself started it in the background", () => {
    expect(startsInFront("background")).toBe(false);
  });
});
