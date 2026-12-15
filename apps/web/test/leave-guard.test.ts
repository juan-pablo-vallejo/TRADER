// What asks before the office leaves a page by its own hand (leave-guard.ts): the command
// menu asks the same question a draft invoice asks of a link.
import { afterEach, describe, expect, it } from "vitest";

import { guardLeaving, mayLeave } from "../src/app/leave-guard";

const HERE = "https://office.test/invoices/abc";
let stop: (() => void) | null = null;
afterEach(() => {
  stop?.();
  stop = null;
});

describe("leaving a page with something not saved", () => {
  it("leaves at once when nothing guards the page", () => {
    expect(mayLeave("/people", HERE)).toBe(true);
  });

  it("asks the guard, and stays when the person cancels", () => {
    let asked = 0;
    stop = guardLeaving(() => {
      asked += 1;
      return false;
    });
    expect(mayLeave("/people?do=invite", HERE)).toBe(false);
    expect(asked).toBe(1);
  });

  it("leaves when the person agrees", () => {
    stop = guardLeaving(() => true);
    expect(mayLeave("/schedule", HERE)).toBe(true);
  });

  it("asks nothing when the address is the same page", () => {
    stop = guardLeaving(() => false);
    expect(mayLeave("/invoices/abc", HERE)).toBe(true);
    expect(mayLeave("/invoices/abc?x=1", HERE)).toBe(true);
  });

  it("asks nothing once the guard is lifted, and a stale lift leaves a newer guard", () => {
    const first = guardLeaving(() => false);
    stop = guardLeaving(() => false);
    first();
    expect(mayLeave("/people", HERE)).toBe(false);
    stop();
    stop = null;
    expect(mayLeave("/people", HERE)).toBe(true);
  });
});
