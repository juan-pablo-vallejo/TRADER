// When the phone may read or ask for a location (src/location-rules.ts): never asked before
// the page that says what a stamp is has been seen, and never asked at all by the app on its
// own, only by that page's button.
import { describe, expect, it } from "vitest";

import { locationRow, locationStep } from "../src/location-rules";

describe("the location the clock stamps", () => {
  it("is read where the person allowed it, and the page is not shown", () => {
    expect(locationStep({ status: "granted", canAskAgain: true }, false)).toBe("read");
    expect(locationStep({ status: "granted", canAskAgain: true }, true)).toBe("read");
  });

  it("never asked yet: the page comes first, and nothing is asked until its button", () => {
    expect(locationStep({ status: "undetermined", canAskAgain: true }, false)).toBe(
      "page",
    );
  });

  it("the page seen and closed: nothing is asked, and the clock works without a location", () => {
    expect(locationStep({ status: "undetermined", canAskAgain: true }, true)).toBe(
      "none",
    );
  });

  it("refused before: never the page, never a prompt", () => {
    expect(locationStep({ status: "denied", canAskAgain: true }, false)).toBe("none");
    expect(locationStep({ status: "denied", canAskAgain: false }, false)).toBe("none");
  });
});

describe("Me's way back to the page", () => {
  const closed = {
    permission: { status: "undetermined" as const, canAskAgain: true },
    seen: true,
    role: "worker" as const,
    stamps: true,
  };
  it("is shown to a worker whose taps are stamped, who closed the page before the phone was asked", () => {
    expect(locationRow(closed)).toBe(true);
  });

  it("is not shown once the phone was asked, before the page was seen, to an admin, or with location off", () => {
    expect(
      locationRow({ ...closed, permission: { status: "granted", canAskAgain: true } }),
    ).toBe(false);
    expect(
      locationRow({ ...closed, permission: { status: "denied", canAskAgain: true } }),
    ).toBe(false);
    expect(
      locationRow({
        ...closed,
        permission: { status: "undetermined", canAskAgain: false },
      }),
    ).toBe(false);
    expect(locationRow({ ...closed, seen: false })).toBe(false);
    expect(locationRow({ ...closed, role: "admin" })).toBe(false);
    expect(locationRow({ ...closed, stamps: false })).toBe(false);
  });
});
