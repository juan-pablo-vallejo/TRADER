// What asks before the office leaves a page by its own hand (leave-guard.ts): the command
// menu asks the same question a draft invoice asks of a link.
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  askedAgain,
  asks,
  guardLeaving,
  mayLeave,
  otherPanel,
} from "../src/app/leave-guard";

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

describe("more than one thing not saved", () => {
  const lifts: (() => void)[] = [];
  afterEach(() => {
    for (const lift of lifts.splice(0)) lift();
  });

  it("asks the last put in place first, and the next only when that one lets go", () => {
    const order: string[] = [];
    let agree = false;
    lifts.push(guardLeaving(() => order.push("first") > 0));
    lifts.push(guardLeaving(() => order.push("second") > 0 && agree));
    expect(mayLeave("/people", HERE)).toBe(false);
    expect(order).toEqual(["second"]);
    agree = true;
    expect(mayLeave("/people", HERE)).toBe(true);
    expect(order).toEqual(["second", "second", "first"]);
  });

  it("asks the same question once for two forms of a page", () => {
    const ask = vi.fn(() => true);
    lifts.push(guardLeaving(ask, { question: "Leave?" }));
    lifts.push(guardLeaving(ask, { question: "Leave?" }));
    expect(mayLeave("/people", HERE)).toBe(true);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("gives one that asks in the page the move, which asks what is left before it is made", () => {
    let held = true;
    let onward: (() => void) | undefined;
    const under = vi.fn(() => true);
    lifts.push(guardLeaving(under));
    lifts.push(
      guardLeaving((_href, go) => {
        onward = go;
        return !held;
      }),
    );
    const go = vi.fn();
    expect(mayLeave("/people", HERE, go)).toBe(false);
    expect(under).not.toHaveBeenCalled();
    held = false;
    onward?.();
    expect(under).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(1);
  });
});

describe("a side panel by its names in the address", () => {
  const LIST = "https://office.test/jobs?status=all&job=a";
  const leaves = otherPanel(["job", "from"]);

  it("is left by its page, by another record and by none, and not by a filter", () => {
    expect(leaves("/people", LIST)).toBe(true);
    expect(leaves("/jobs?status=all&job=b", LIST)).toBe(true);
    expect(leaves("/jobs?status=all", LIST)).toBe(true);
    expect(leaves("/jobs?status=open&job=a", LIST)).toBe(false);
    expect(leaves("/jobs?job=a&do=job", LIST)).toBe(false);
  });

  it("holds a Back only while it has something to lose", () => {
    let typed = true;
    stop = guardLeaving(() => false, { leaves, holds: () => typed });
    expect(asks("/jobs?status=all", LIST)).toBe(true);
    expect(asks("/jobs?job=a", LIST)).toBe(false);
    typed = false;
    expect(asks("/jobs?status=all", LIST)).toBe(false);
  });

  it("holds a Back made while its question stands as well, and says the question again", () => {
    let standing = false;
    stop = guardLeaving(() => false, {
      leaves,
      holds: () => true,
      again: () => standing,
    });
    expect(askedAgain()).toBe(false);
    standing = true;
    expect(asks("/jobs?status=all", LIST)).toBe(true);
    expect(askedAgain()).toBe(true);
  });

  it("holds a Back out of a page whose form is changed, and not one within it", () => {
    stop = guardLeaving(() => false);
    expect(asks("/people", LIST)).toBe(true);
    expect(asks("/jobs?status=all", LIST)).toBe(false);
  });
});
