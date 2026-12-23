// What asks before the office leaves a page by its own hand (leave-guard.ts): the command
// menu asks the same question a draft invoice asks of a link.
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  guardLeaving,
  guardTraversal,
  mayLeave,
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
