// The header's held room (name-room.ts): a size read back from a cookie anyone can write,
// so only two small whole numbers are ever taken from it.
import { describe, expect, it } from "vitest";

import { roomFrom, roomText } from "../src/app/name-room";

describe("the room the person's name last took", () => {
  it("is read back as it was kept", () => {
    expect(roomFrom(roomText({ wide: 108.4, narrow: 63.6 }))).toEqual({
      wide: 108,
      narrow: 64,
    });
    expect(roomFrom("0.72")).toEqual({ wide: 0, narrow: 72 });
  });

  it("holds nothing when the cookie is absent or is not two widths", () => {
    for (const value of [
      undefined,
      null,
      "",
      "108",
      "108.",
      "a.b",
      "108.64.2",
      "-5.64",
    ]) {
      expect([value, roomFrom(value)]).toEqual([value, null]);
    }
  });

  it("takes no width a name could not have", () => {
    expect(roomFrom("9999.64")).toBeNull();
    expect(roomFrom("401.64")).toBeNull();
    expect(roomText({ wide: 5000, narrow: 64 })).toBe("400.64");
    // Nothing but digits reaches an attribute.
    expect(roomFrom('108"onload=x.64')).toBeNull();
  });
});
