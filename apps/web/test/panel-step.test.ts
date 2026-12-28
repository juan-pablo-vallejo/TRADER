// The address a side panel's closing leaves (panel-step.ts): the list as it stands, without
// the panel.
import { describe, expect, it } from "vitest";

import { landed } from "../src/app/panel-step";

const at = (rest: string) => `https://office.test${rest}`;

describe("the address a closed panel leaves", () => {
  it("is the one the panel was opened over", () => {
    expect(landed(at("/jobs?job=a"), at("/jobs"), ["job", "from"])).toBe("/jobs");
  });

  it("keeps a filter changed while the panel was open", () => {
    expect(landed(at("/jobs?status=all&job=b"), at("/jobs"), ["job", "from"])).toBe(
      "/jobs?status=all",
    );
    expect(landed(at("/jobs?job=b"), at("/jobs?status=all"), ["job", "from"])).toBe(
      "/jobs",
    );
  });

  it("gives back a filter whose name the panel used for its own", () => {
    expect(
      landed(at("/schedule?do=shift&who=b&day=2026-11-17"), at("/schedule?who=a"), [
        "do",
        "who",
        "day",
      ]),
    ).toBe("/schedule?who=a");
  });

  it("opens again the panel another was opened over", () => {
    expect(landed(at("/jobs?do=job"), at("/jobs?job=a"), ["do", "job"])).toBe(
      "/jobs?job=a",
    );
  });
});
