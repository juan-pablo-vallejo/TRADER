// A tap as the provider writes it (src/sync/capture.ts): to the store and nowhere else, and
// a write the store throws on is said, reported and leaves nothing behind. And the second
// tap right after one on Today, which does nothing (src/sync/today.ts, tapHold).
import type { PullOutput } from "@trader/api/contract";
import superjson from "superjson";
import { describe, expect, it } from "vitest";

import { createMinter } from "../../src/ids";
import { capture, type Captured } from "../../src/sync/capture";
import type { Tap } from "../../src/sync/clock";
import { SNAPSHOT_KEY, SNAPSHOT_SHAPE } from "../../src/sync/engine";
import { tapHold } from "../../src/sync/today";
import { memoryStore } from "../memory-store";

const ME = "01900000-0000-7000-8000-000000000001";
const JOB = "01900000-0000-7000-8000-00000000000a";
const OTHER = "01900000-0000-7000-8000-00000000000b";
const T0 = Date.UTC(2026, 10, 16, 12, 0, 0);

const data: PullOutput = {
  serverNow: new Date(T0),
  me: { id: ME, role: "worker", name: "Luis" },
  company: { name: "Co", timezone: "America/New_York", phone: null },
  scheduleEnforced: false,
  locationStamps: false,
  arrivalOffer: false,
  shifts: [],
  jobs: [],
  sessions: [],
  events: [],
};

async function setUp() {
  const store = memoryStore();
  await store.write(
    SNAPSHOT_KEY,
    superjson.stringify({ shape: SNAPSHOT_SHAPE, pulledAt: T0, data }),
  );
  const reported: unknown[] = [];
  const deps = {
    now: () => T0,
    mint: createMinter((n) => new Uint8Array(n).fill(7)),
    location: () => null,
    report: (error: unknown) => reported.push(error),
  };
  return { store, reported, deps };
}

describe("a tap", () => {
  it("is saved to the phone's store", async () => {
    const { store, reported, deps } = await setUp();
    const done = await capture(store, { action: "start", jobId: JOB }, deps);
    expect(done).toBe("saved");
    expect(store.rows.map((r) => r.payload.type)).toEqual(["started"]);
    expect(reported).toEqual([]);
  });

  it("that makes no sense from where the clock stands writes nothing and says nothing", async () => {
    const { store, deps } = await setUp();
    expect(await capture(store, { action: "end" }, deps)).toBe("none");
    expect(store.rows).toEqual([]);
  });

  it("whose write the store throws on is not saved, is reported, and leaves no record", async () => {
    const { store, reported, deps } = await setUp();
    const broken = new Error("disk full");
    store.append = () => Promise.reject(broken);
    expect(await capture(store, { action: "start", jobId: JOB }, deps)).toBe("failed");
    expect(reported).toEqual([broken]);
    expect(store.rows).toEqual([]);
  });
});

// Today's clock buttons as the screen presses them (app/(tabs)/today.tsx, press): each
// through the hold, which a saved tap starts, on a clock the test sets. A tap on a
// notification's offer writes without it (arrival.tsx).
async function today() {
  const { store, deps } = await setUp();
  const phone = { clock: T0 };
  const hold = tapHold(() => phone.clock);
  const offer = async (what: Tap) => {
    const done = await capture(store, what, { ...deps, now: () => phone.clock });
    if (done === "saved") hold.saved();
    return done;
  };
  const press = async (what: Tap) => {
    const acts: Promise<Captured>[] = [];
    hold.press(() => acts.push(offer(what)));
    return acts[0] ?? "held";
  };
  const entries = () => store.rows.map((r) => r.payload.type);
  return { store, phone, press, offer, entries };
}

describe("a second tap on Today", () => {
  // The failure: Start break tapped twice. End break has taken its place by the second tap,
  // so the break ended a quarter of a second in and lunch was counted as work.
  it("does nothing within a second of a saved one, on the button that has taken its place", async () => {
    const { phone, press, entries } = await today();
    const twice = async (first: Tap, second: Tap) => {
      phone.clock += 60_000;
      expect(await press(first)).toBe("saved");
      phone.clock += 250;
      expect(await press(second)).toBe("held");
    };
    await twice({ action: "start", jobId: JOB }, { action: "end" });
    await twice({ action: "pause" }, { action: "resume" });
    await twice({ action: "resume" }, { action: "switch", jobId: OTHER });
    await twice({ action: "switch", jobId: OTHER }, { action: "pause" });
    await twice({ action: "end" }, { action: "start", jobId: OTHER });
    // One entry a press, and a switch's two.
    expect(entries()).toEqual([
      "started",
      "paused",
      "resumed",
      "ended",
      "started",
      "ended",
    ]);
  });

  it("is taken once the second has passed, and tapping through it makes it no longer", async () => {
    const { phone, press, entries } = await today();
    await press({ action: "start", jobId: JOB });
    for (let ms = 100; ms < 1000; ms += 100) {
      phone.clock = T0 + ms;
      expect(await press({ action: "pause" })).toBe("held");
    }
    phone.clock = T0 + 1000;
    expect(await press({ action: "pause" })).toBe("saved");
    expect(entries()).toEqual(["started", "paused"]);
  });

  it("is taken at once on a clock set back, or ahead, since the save", async () => {
    for (const jump of [-3_600_000, -1, 3_600_000]) {
      const { phone, press, entries } = await today();
      await press({ action: "start", jobId: JOB });
      phone.clock = T0 + jump;
      expect(await press({ action: "pause" })).toBe("saved");
      expect(entries()).toEqual(["started", "paused"]);
    }
  });

  it("is taken at once after one that wrote nothing, or was not saved", async () => {
    const { store, press, entries } = await today();
    expect(await press({ action: "end" })).toBe("none");
    const append = store.append;
    store.append = () => Promise.reject(new Error("disk full"));
    expect(await press({ action: "start", jobId: JOB })).toBe("failed");
    store.append = append;
    expect(await press({ action: "start", jobId: JOB })).toBe("saved");
    expect(entries()).toEqual(["started"]);
  });

  it("is only the buttons': a tap on a notification is written within the second", async () => {
    const { phone, press, offer, entries } = await today();
    await press({ action: "start", jobId: JOB });
    phone.clock += 250;
    expect(await offer({ action: "end" })).toBe("saved");
    expect(entries()).toEqual(["started", "ended"]);
  });
});
