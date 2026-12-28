// A tap as the provider writes it (src/sync/capture.ts): to the store and nowhere else, and
// a write the store throws on is said, reported and leaves nothing behind. And the second
// tap right after one on Today, or right after a page gave way to Today under the finger,
// which does nothing (src/sync/today.ts, tapHold).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { PullOutput } from "@trader/api/contract";
import superjson from "superjson";
import { describe, expect, it } from "vitest";

import { createMinter } from "../../src/ids";
import { capture, type Captured } from "../../src/sync/capture";
import type { Tap } from "../../src/sync/clock";
import { SNAPSHOT_KEY, SNAPSHOT_SHAPE } from "../../src/sync/engine";
import { type Front, frontOf, tapHold } from "../../src/sync/today";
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
// through the hold, which a saved tap starts, and a page that gives way to Today, on a clock
// the test sets. A tap on a notification's offer writes without it (arrival.tsx).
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
  return { store, phone, press, offer, front: hold.front, entries };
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

describe("a second press on a page that gave way to Today", () => {
  const start: Tap = { action: "start", jobId: JOB };
  const TODAY = ["(tabs)", "today"];
  // Every way there, in the router's own segments, as the layouts read them.
  const WAYS: Record<string, string[][]> = {
    "sign-in": [["sign-in"]],
    "sign-in by way of the address Google's sheet comes back to": [
      ["sign-in"],
      ["sso-callback"],
    ],
    "the offer of a faster sign-in": [["sign-in"], ["biometric-offer"]],
    "the page about the location": [TODAY, ["location-page"]],
    "the page on the clock by notification": [TODAY, ["arrival-page"]],
    "a link to no screen, by way of the index": [["+not-found"], []],
  };

  // The failure: "Not now" pressed twice, a quarter of a second apart. The page had gone, Clock
  // in stood where its button was, and a worker who wanted no offer was on the clock.
  it("clocks nobody in within a second, whichever page it was", async () => {
    for (const [way, before] of Object.entries(WAYS)) {
      const { phone, press, front, entries } = await today();
      for (const segments of before) front(frontOf(segments));
      phone.clock += 60_000;
      const gone = phone.clock;
      front(frontOf(TODAY));
      for (const ms of [0, 120, 250, 400, 999]) {
        phone.clock = gone + ms;
        expect([way, ms, await press(start)]).toEqual([way, ms, "held"]);
      }
      expect(entries()).toEqual([]);
      phone.clock = gone + 1000;
      expect([way, await press(start)]).toEqual([way, "saved"]);
      expect(entries()).toEqual(["started"]);
    }
  });

  // The screen that asks for a newer app stands over the tabs, and what stands in for a screen
  // that failed in its place: neither is an address, and both say so themselves.
  it("does nothing either under Clock out, where the page stood over a running clock", async () => {
    const { phone, press, front, entries } = await today();
    front(frontOf(TODAY));
    expect(await press(start)).toBe("saved");
    phone.clock += 60_000;
    front("page");
    phone.clock += 5_000;
    front("today");
    phone.clock += 250;
    expect(await press({ action: "end" })).toBe("held");
    expect(await press({ action: "pause" })).toBe("held");
    phone.clock += 750;
    expect(await press({ action: "end" })).toBe("saved");
    expect(entries()).toEqual(["started", "ended"]);
  });

  it("is taken at once on a clock set back, or ahead, since the page went", async () => {
    for (const jump of [-3_600_000, -1, 3_600_000]) {
      const { phone, press, front, entries } = await today();
      front("page");
      front("today");
      phone.clock = T0 + jump;
      expect(await press(start)).toBe("saved");
      expect(entries()).toEqual(["started"]);
    }
  });

  it("holds nothing at the app's own opening, nor after a press on a tab", async () => {
    const ME_TAB = ["(tabs)", "me"];
    for (const way of [
      // It opens on the index, which draws nothing, or on Today itself.
      [[], TODAY],
      [TODAY],
      // Told again of the same screen: a sheet of Today's has closed over it.
      [TODAY, TODAY],
      [TODAY, ["(tabs)", "week"], TODAY],
      // A page that gave way to Me, and Today from there.
      [ME_TAB, ["location-page"], ME_TAB, TODAY],
    ]) {
      const { press, front, entries } = await today();
      for (const segments of way) front(frontOf(segments));
      expect([way, await press(start)]).toEqual([way, "saved"]);
      expect(entries()).toEqual(["started"]);
    }
  });

  it("is only the buttons': a tap on a notification is written within that second", async () => {
    const { phone, offer, front, entries } = await today();
    front("page");
    front("today");
    phone.clock += 250;
    expect(await offer(start)).toBe("saved");
    expect(entries()).toEqual(["started"]);
  });

  it("has a second of its own within a saved tap's, which a press on a tab never ends", async () => {
    const { phone, press, front, entries } = await today();
    front("today");
    await press(start);
    phone.clock = T0 + 400;
    front("tab");
    front("today");
    expect(await press({ action: "pause" })).toBe("held");
    phone.clock = T0 + 900;
    front("page");
    front("today");
    phone.clock = T0 + 1899;
    expect(await press({ action: "pause" })).toBe("held");
    phone.clock = T0 + 1900;
    expect(await press({ action: "pause" })).toBe("saved");
    expect(entries()).toEqual(["started", "paused"]);
  });

  const src = fileURLToPath(new URL("../../src", import.meta.url).href);
  const files = (dir: string) =>
    readdirSync(join(src, dir), { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .sort();

  // A screen the table does not name is a page, so one added to the app holds the buttons too.
  it("knows every screen of the app: Today, a tab, or a page that can give way to it", () => {
    const fronts: Record<string, Front | null> = {};
    for (const file of files("app")) {
      const path = file.replace(/\.tsx$/, "").split("/");
      if (path.at(-1) === "_layout") continue;
      fronts[path.join("/")] = frontOf(path.filter((part) => part !== "index"));
    }
    expect(fronts).toEqual({
      "(tabs)/crew": "tab",
      "(tabs)/invoices/[id]": "tab",
      "(tabs)/invoices/index": "tab",
      "(tabs)/me": "tab",
      "(tabs)/schedule": "tab",
      "(tabs)/today": "today",
      "(tabs)/week": "tab",
      "+not-found": "page",
      "arrival-page": "page",
      "biometric-offer": "page",
      index: null,
      "location-page": "page",
      "sign-in": "page",
      "sso-callback": null,
    });
  });

  it("is told by both layouts and by what stands in for a screen, and by nothing else", () => {
    const told = files(".").filter((file) =>
      readFileSync(join(src, file), "utf8").includes("clockHold.front("),
    );
    expect(told).toEqual([
      "app/(tabs)/_layout.tsx",
      "app/_layout.tsx",
      "ui/fallback.tsx",
    ]);
  });
});
