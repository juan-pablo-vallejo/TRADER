// The office's own steps in the browser's history (panel-step.ts): the address a side panel's
// closing leaves, which is the list as it stands, without the panel; and a Back over something
// not saved, which is put back, asked about, and made again on a yes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

describe("a Back or Forward from a page with something not saved", () => {
  // The browser's history: a move is made a moment after it is asked for, and told to who
  // listens, in turn. A step the page asks for while a press is landing is lost, as in Chrome.
  // `drawn` is what reaches Next's listener, which stands last.
  const drawn: string[] = [];
  let entries: URL[];
  let index: number;
  // How many too many the browser counts, until it is gone through.
  let ahead: number;
  // Whether it tells its place in the list at all.
  let tells: boolean;
  let landing: number;
  let heard: ((e: Pick<PopStateEvent, "stopImmediatePropagation">) => void)[];
  const press = (by: number) => {
    landing += 1;
    setTimeout(() => {
      landing -= 1;
      const next = entries[index + by];
      if (next === undefined) return;
      index += by;
      ahead = 0;
      let stopped = false;
      const e = { stopImmediatePropagation: () => void (stopped = true) };
      for (const listener of heard) if (!stopped) listener(e);
      if (!stopped) drawn.push(next.pathname);
    });
  };
  const go = (by: number) => {
    if (landing === 0) press(by);
  };
  const now = () => entries[index]!.pathname;
  const landings = () => vi.advanceTimersByTimeAsync(50);
  // The page at `index` with a changed form, whose question gets these answers.
  const changed = async (...answers: boolean[]) => {
    vi.resetModules();
    const { guardLeaving } = await import("../src/app/leave-guard");
    const { remember } = await import("../src/app/panel-step");
    const ask = vi.fn(() => answers.shift() ?? false);
    remember();
    guardLeaving(ask);
    return ask;
  };
  // The same page with a panel, whose question stands in the page until it is answered.
  // `said`: where each question was about, and each time one was said again.
  const typedIn = async () => {
    heard = [];
    drawn.length = 0;
    index = 2;
    vi.resetModules();
    const { guardLeaving } = await import("../src/app/leave-guard");
    const { remember } = await import("../src/app/panel-step");
    const said: string[] = [];
    let held = true;
    let onward: (() => void) | undefined;
    remember();
    guardLeaving(
      (href, go) => {
        if (!held) return true;
        said.push(new URL(href).pathname);
        onward = go;
        return false;
      },
      {
        holds: () => held,
        again: () => onward !== undefined && said.push("again") > 0,
      },
    );
    const discard = () => {
      held = false;
      onward?.();
    };
    return { said, discard };
  };
  beforeEach(() => {
    vi.useFakeTimers();
    drawn.length = 0;
    heard = [];
    entries = ["/today", "/invoices", "/settings", "/people"].map((p) => new URL(at(p)));
    index = 2;
    ahead = 0;
    tells = true;
    landing = 0;
    vi.stubGlobal("window", {
      get location() {
        return entries[index];
      },
      get navigation() {
        return tells ? { currentEntry: { index: index + ahead } } : undefined;
      },
      history: { state: null, go },
      addEventListener: (_type: string, listener: (typeof heard)[number]) =>
        heard.push(listener),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("asks with the page as it was, and stays there on a no, each time", async () => {
    const ask = await changed(false, false);
    for (const times of [1, 2]) {
      press(-1);
      await landings();
      expect(ask).toHaveBeenCalledTimes(times);
      expect(now()).toBe("/settings");
    }
    expect(drawn).toEqual([]);
  });

  it("goes one page back on a yes, asked once, after a no as well", async () => {
    const ask = await changed(false, true);
    press(-1);
    await landings();
    press(-1);
    await landings();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(now()).toBe("/invoices");
    expect(drawn).toEqual(["/invoices"]);
  });

  it("goes forward the same way", async () => {
    await changed(true);
    press(1);
    await landings();
    expect(now()).toBe("/people");
    expect(drawn).toEqual(["/people"]);
  });

  it("goes as far as was asked, where that is more than one page", async () => {
    const ask = await changed(false, true);
    press(-2);
    await landings();
    expect(now()).toBe("/settings");
    press(-2);
    await landings();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(now()).toBe("/today");
    expect(drawn).toEqual(["/today"]);
  });

  // The failure: each landing sent a step of its own to put it back, one too many, and a yes
  // then went nowhere, or forward.
  it("asks once for two presses that land before the first is put back, and goes where the first asked on a yes", async () => {
    for (const [start, to] of [
      [2, "/invoices"],
      [3, "/settings"],
    ] as const) {
      heard = [];
      drawn.length = 0;
      index = start;
      const left = now();
      const ask = await changed(false, true);
      for (const times of [1, 2]) {
        press(-1);
        press(-1);
        await landings();
        expect(ask).toHaveBeenCalledTimes(times);
        expect(now()).toBe(times === 1 ? left : to);
      }
      expect(drawn).toEqual([to]);
    }
  });

  // The failure: a second Back was taken for the answer, and what was typed was gone.
  it("is no answer to a question that stands in the page, however many and however soon", async () => {
    for (const by of [-1, 1])
      for (const apart of [0, 1, 2, 3, 50])
        for (const times of [1, 2, 3, 4]) {
          const { said, discard } = await typedIn();
          press(-1);
          for (let n = 0; n < times; n += 1) {
            await vi.advanceTimersByTimeAsync(apart);
            press(by);
          }
          await landings();
          expect(now()).toBe("/settings");
          expect(said[0]).toBe("/invoices");
          expect(said.slice(1).every((word) => word === "again")).toBe(true);
          // Each one that came once the page stood again says it again.
          if (apart === 50) expect(said).toHaveLength(1 + times);
          expect(drawn).toEqual([]);
          discard();
          await landings();
          expect(now()).toBe("/invoices");
          expect(drawn).toEqual(["/invoices"]);
        }
  });

  it("goes where the question was about, where a further press is put back as it is answered", async () => {
    for (const by of [-1, 1]) {
      const { said, discard } = await typedIn();
      press(-1);
      await landings();
      press(by);
      // Landed, and not yet stepped back from.
      await vi.advanceTimersByTimeAsync(0);
      expect(now()).not.toBe("/settings");
      discard();
      await landings();
      expect(said).toEqual(["/invoices"]);
      expect(now()).toBe("/invoices");
      expect(drawn).toEqual(["/invoices"]);
    }
  });

  // The failure: it went on past the page, a step at a time, and never came back to it.
  it("comes back to the page where presses the other way carried it past, and asks about the first", async () => {
    for (const [first, then, to] of [
      [1, -2, "/people"],
      [1, -3, "/people"],
      [-1, 2, "/invoices"],
    ] as const) {
      const { said, discard } = await typedIn();
      press(first);
      press(then);
      await landings();
      expect(now()).toBe("/settings");
      expect(said).toEqual([to]);
      expect(drawn).toEqual([]);
      discard();
      await landings();
      expect(now()).toBe(to);
      expect(drawn).toEqual([to]);
    }
  });

  // The failure: a Forward was put back by a step further forward, so nothing was asked, and
  // the address named another page than the one that stood.
  it("does the same where the browser does not tell its place in the list", async () => {
    tells = false;
    for (const [start, by, to] of [
      [2, -1, "/invoices"],
      [2, 1, "/people"],
      [1, 1, "/settings"],
    ] as const) {
      heard = [];
      drawn.length = 0;
      index = start;
      const left = now();
      const ask = await changed(false, true);
      for (const times of [1, 2]) {
        press(by);
        await vi.advanceTimersByTimeAsync(1100);
        expect(ask).toHaveBeenCalledTimes(times);
        expect(now()).toBe(times === 1 ? left : to);
      }
      expect(drawn).toEqual([to]);
    }
  });

  it("does the same where the browser counts its own place wrong", async () => {
    for (const [by, to] of [
      [-1, "/invoices"],
      [1, "/people"],
    ] as const) {
      heard = [];
      drawn.length = 0;
      [index, ahead] = [2, 1];
      const ask = await changed(false, true);
      press(by);
      await landings();
      expect(ask).toHaveBeenCalledTimes(1);
      expect(now()).toBe("/settings");
      press(by);
      await landings();
      expect(ask).toHaveBeenCalledTimes(2);
      expect(now()).toBe(to);
      expect(drawn).toEqual([to]);
    }
  });
});
