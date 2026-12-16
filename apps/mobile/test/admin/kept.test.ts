// The admin's kept reads: one answer per read, shared by every screen that shows it, kept
// with the time it arrived, read again behind it, and never cleared by a failed read.
import { describe, expect, it } from "vitest";

import {
  bandCounts,
  changedBy,
  createKept,
  FRESH_MS,
  keptDay,
  READS,
  signedAs,
} from "../../src/admin/kept";

// A clock the test moves, and a read whose answers the test hands out one at a time.
function rig() {
  let t = 1_000_000;
  const kept = createKept(() => t);
  const calls: { resolve: (v: string) => void; reject: (e: Error) => void }[] = [];
  const fetch = () =>
    new Promise<string>((resolve, reject) => calls.push({ resolve, reject }));
  const tick = (ms: number) => (t += ms);
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return { kept, calls, fetch, tick, settle, now: () => t };
}

describe("a kept read", () => {
  it("starts empty, and reads once when two screens ask at once", async () => {
    const { kept, calls, fetch, settle } = rig();
    expect(kept.get("a")).toMatchObject({ value: null, at: null, reading: false });
    const one = kept.read("a", fetch);
    const two = kept.read("a", fetch);
    expect(calls).toHaveLength(1);
    expect(kept.get("a").reading).toBe(true);
    calls[0]!.resolve("first");
    await Promise.all([one, two]);
    await settle();
    expect(kept.get("a")).toMatchObject({
      value: "first",
      reading: false,
      failed: false,
    });
  });

  it("is fresh for 30 seconds: no call inside them, one after", async () => {
    const { kept, calls, fetch, tick, now } = rig();
    const first = kept.read("a", fetch);
    calls[0]!.resolve("first");
    await first;
    expect(kept.get("a").at).toBe(now());
    tick(FRESH_MS - 1);
    await kept.read("a", fetch);
    expect(calls).toHaveLength(1);
    tick(1);
    void kept.read("a", fetch);
    expect(calls).toHaveLength(2);
    // Shown at once while it reads behind it.
    expect(kept.get("a")).toMatchObject({ value: "first", reading: true });
  });

  it("reads inside the 30 seconds when asked to", async () => {
    const { kept, calls, fetch } = rig();
    const first = kept.read("a", fetch);
    calls[0]!.resolve("first");
    await first;
    void kept.read("a", fetch, { force: true });
    expect(calls).toHaveLength(2);
  });

  it("keeps the last answer and its time when a read fails", async () => {
    const { kept, calls, fetch, tick } = rig();
    const first = kept.read("a", fetch);
    calls[0]!.resolve("first");
    await first;
    const at = kept.get("a").at;
    tick(FRESH_MS);
    const second = kept.read("a", fetch);
    calls[1]!.reject(new Error("offline"));
    await second;
    expect(kept.get("a")).toMatchObject({ value: "first", at, failed: true });
    // A later answer clears the failure.
    const third = kept.read("a", fetch, { force: true });
    calls[2]!.resolve("third");
    await third;
    expect(kept.get("a")).toMatchObject({ value: "third", failed: false });
  });

  it("never lets an older answer land over a newer one", async () => {
    const { kept, calls, fetch } = rig();
    void kept.read("a", fetch);
    void kept.invalidate(() => true);
    // The first read's fetcher was kept, so the invalidation read again.
    expect(calls).toHaveLength(2);
    calls[1]!.resolve("newer");
    await new Promise((r) => setTimeout(r, 0));
    calls[0]!.resolve("older");
    await new Promise((r) => setTimeout(r, 0));
    expect(kept.get("a").value).toBe("newer");
    expect(kept.get("a").reading).toBe(false);
  });

  it("marks what a write changed stale, and reads it again at once", async () => {
    const { kept, calls, fetch } = rig();
    const a = kept.read("a", fetch);
    const b = kept.read("b", fetch);
    calls[0]!.resolve("a1");
    calls[1]!.resolve("b1");
    await Promise.all([a, b]);
    const again = kept.invalidate((key) => key === "a");
    expect(kept.get("a").stale).toBe(true);
    expect(kept.get("b").stale).toBe(false);
    expect(calls).toHaveLength(3);
    calls[2]!.resolve("a2");
    await again;
    expect(kept.get("a")).toMatchObject({ value: "a2", stale: false });
  });

  it("reads nothing for a write that changed a read no screen has made", async () => {
    const { kept, calls } = rig();
    await kept.invalidate(() => true);
    expect(calls).toHaveLength(0);
    expect(kept.get("a").value).toBeNull();
  });

  it("forgets everything on clear, and drops an answer still in the air", async () => {
    const { kept, calls, fetch } = rig();
    const first = kept.read("a", fetch);
    kept.clear();
    calls[0]!.resolve("someone else's");
    await first;
    expect(kept.get("a")).toMatchObject({ value: null, at: null, reading: false });
  });

  it("tells its listeners of each change, and gives the same view while nothing changed", async () => {
    const { kept, calls, fetch } = rig();
    let heard = 0;
    const stop = kept.subscribe(() => (heard += 1));
    const view = kept.get("a");
    expect(kept.get("a")).toBe(view);
    const first = kept.read("a", fetch);
    calls[0]!.resolve("first");
    await first;
    expect(heard).toBeGreaterThanOrEqual(2);
    const now = kept.get("a");
    expect(kept.get("a")).toBe(now);
    stop();
    kept.clear();
    expect(heard).toBeGreaterThanOrEqual(2);
  });
});

describe("the answers kept", () => {
  it("are given for every read a match names, and none never answered", async () => {
    const { kept, calls, fetch } = rig();
    const a = kept.read(READS.week("2026-12-07"), fetch);
    const b = kept.read(READS.week("2026-12-14"), fetch);
    void kept.read(READS.today, fetch);
    void kept.read(READS.week("2026-12-21"), fetch);
    calls[0]!.resolve("w1");
    calls[1]!.resolve("w2");
    await Promise.all([a, b]);
    expect(kept.all((key) => key.startsWith("shift.week:")).sort()).toEqual(["w1", "w2"]);
  });
});

describe("whose answers are kept", () => {
  const signedIn = "admin";
  it("are still theirs when the first pull names the person", () => {
    expect(signedAs({ signedIn, person: null }, signedIn, "a")).toEqual({
      other: false,
      now: { signedIn, person: "a" },
    });
  });

  it("are someone else's when a pull names another person, or the session changes", () => {
    expect(signedAs({ signedIn, person: "a" }, signedIn, "b").other).toBe(true);
    expect(signedAs({ signedIn, person: "a" }, "worker", null)).toEqual({
      other: true,
      now: { signedIn: "worker", person: null },
    });
  });

  it("stay theirs while no pull names anyone", () => {
    expect(signedAs({ signedIn, person: "a" }, signedIn, null)).toEqual({
      other: false,
      now: { signedIn, person: "a" },
    });
  });
});

describe("what a write changes", () => {
  it("names today's answer and the weeks for a shift's writes", () => {
    for (const write of ["add", "edit", "remove", "endEarly", "move"] as const) {
      const match = changedBy(write);
      expect(match(READS.today)).toBe(true);
      expect(match(READS.week("2026-12-14"))).toBe(true);
      expect(match(READS.people)).toBe(false);
      expect(match(READS.invoices)).toBe(false);
      expect(match(READS.invoice("x"))).toBe(false);
    }
  });

  it("names the invoice list, its figures, every invoice and today's money for a payment", () => {
    const match = changedBy("pay");
    for (const key of [READS.invoices, READS.totals, READS.invoice("x"), READS.today])
      expect([key, match(key)]).toEqual([key, true]);
    expect(match(READS.week("2026-12-14"))).toBe(false);
    expect(match(READS.people)).toBe(false);
  });

  it("names the invoice list and every invoice for an email, whose Not sent it ends", () => {
    const match = changedBy("send");
    expect(match(READS.invoices)).toBe(true);
    expect(match(READS.invoice("x"))).toBe(true);
    expect(match(READS.totals)).toBe(false);
    expect(match(READS.today)).toBe(false);
  });

  it("names today's answer alone for a jobsite's location", () => {
    const match = changedBy("locate");
    expect(match(READS.today)).toBe(true);
    expect(match(READS.week("2026-12-14"))).toBe(false);
  });
});

describe("the day an answer is as of", () => {
  const zone = "America/New_York";
  it("is none when it arrived today, in the company's zone", () => {
    const now = Date.UTC(2026, 11, 14, 20, 0);
    expect(keptDay(Date.UTC(2026, 11, 14, 14, 0), now, zone)).toBeNull();
  });

  it("is its day when it arrived on another", () => {
    // 03:00 UTC on the 14th is the evening of the 13th in New York.
    const now = Date.UTC(2026, 11, 14, 20, 0);
    expect(keptDay(Date.UTC(2026, 11, 14, 3, 0), now, zone)).toBe("2026-12-13");
  });
});

describe("an admin's own details", () => {
  it("are a kept read, and the one a change to them marks stale", () => {
    const match = changedBy("profile");
    expect(match(READS.me)).toBe(true);
    expect(match(READS.today)).toBe(false);
    expect(match(READS.week("2026-12-14"))).toBe(false);
    // No other write touches them.
    for (const write of ["add", "move", "locate", "pay", "send"] as const) {
      expect(changedBy(write)(READS.me)).toBe(false);
    }
  });
});

describe("the day's counts on an admin's band", () => {
  const labels = { working: "On the clock", late: "Late", expected: "Expected" };

  it("are who is on the clock, a break among them, who is late and who is expected", () => {
    expect(bandCounts({ working: 2, break: 1, late: 1, expected: 4 }, labels)).toBe(
      "3 On the clock · 1 Late · 4 Expected",
    );
  });

  it("are nothing before the day's answer has come", () => {
    expect(bandCounts(null, labels)).toBeUndefined();
  });
});
