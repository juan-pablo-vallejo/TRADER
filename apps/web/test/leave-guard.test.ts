// What asks before the office leaves a page by its own hand (leave-guard.ts): the command
// menu asks the same question a draft invoice asks of a link.
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  guardLeaving,
  guardTraversal,
  holding,
  mayLeave,
  otherPanel,
  type Traversal,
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
    expect(holding("/jobs?status=all", LIST)).toBe(true);
    expect(holding("/jobs?job=a", LIST)).toBe(false);
    typed = false;
    expect(holding("/jobs?status=all", LIST)).toBe(false);
  });

  it("lets a Back made while its question stands be the answer", () => {
    stop = guardLeaving(() => false, { leaves, holds: () => true, asking: () => true });
    expect(holding("/jobs?status=all", LIST)).toBe(false);
  });

  it("leaves a page's own question to the traversal guard", () => {
    stop = guardLeaving(() => false);
    expect(holding("/people", LIST)).toBe(false);
  });
});

describe("the browser's Back and Forward from a page with something not saved", () => {
  // The browser's navigation, as the guard uses it: a refused traversal goes nowhere, and
  // one the guard makes itself comes back through the same event.
  function browser(answer: () => boolean) {
    let listener: ((e: Traversal) => void) | null = null;
    const went: string[] = [];
    const ask = vi.fn(answer);
    const go = (
      url: string,
      { type = "traverse", cancelable = true, key = url } = {},
    ): boolean => {
      let refused = false;
      listener?.({
        navigationType: type,
        cancelable,
        destination: { url, key },
        preventDefault: () => {
          refused = true;
        },
      });
      if (!refused) went.push(url);
      return !refused;
    };
    const lift = guardTraversal(
      {
        addEventListener: (_type, held) => {
          listener = held;
        },
        removeEventListener: () => {
          listener = null;
        },
        traverseTo: (key) => {
          go(key);
          return { committed: Promise.resolve(), finished: Promise.resolve() };
        },
      },
      () => HERE,
    );
    stop = guardLeaving(ask);
    return { go, went, ask, lift };
  }
  const LIST = "https://office.test/invoices";
  const settle = () => new Promise((done) => setTimeout(done, 5));

  it("asks, and stays when the person cancels", async () => {
    const { go, went, ask } = browser(() => false);
    expect(go(LIST)).toBe(false);
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(went).toEqual([]);
    // The next Back asks again.
    go(LIST);
    await settle();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("goes where Back was going when the person agrees, asking once", async () => {
    const { go, went, ask } = browser(() => true);
    go(LIST);
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(went).toEqual([LIST]);
  });

  it("asks once for two presses", async () => {
    const { go, ask } = browser(() => false);
    go(LIST);
    go(LIST);
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("leaves alone a link, the same page, and what the browser will not have stopped", async () => {
    const { go, ask } = browser(() => false);
    expect(go(LIST, { type: "push" })).toBe(true);
    expect(go(`${HERE}?x=1`)).toBe(true);
    expect(go(LIST, { cancelable: false })).toBe(true);
    await settle();
    expect(ask).not.toHaveBeenCalled();
  });

  it("does nothing once lifted, or where the browser has no such event", () => {
    const { go, lift } = browser(() => false);
    lift();
    expect(go(LIST)).toBe(true);
    expect(() => guardTraversal(undefined, () => HERE)()).not.toThrow();
  });
});
