// Google's 30 days, with a clock passed in: a place read 25 days ago is read again by its
// id; one older than 30 days that cannot be read again loses its coordinates and radius,
// its id and address kept, and comes back once it is found again, as the place of a job that
// never had one does; pasted and phone locations never expire. What a run may ask is
// counted. Run as an admin under the wall, after that admin's read has answered.
import { jobs } from "@trader/db/schema";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { JOBSITE_RADIUS_M } from "../../src/contract/limits";
import { createContext } from "../../src/core/context";
import { localDirectory } from "../../src/core/identity";
import type { AppUser } from "../../src/core/resolve-user";
import {
  createCallerFactory,
  inCallerTransaction,
  PROTECTED_TIMEOUTS,
} from "../../src/core/trpc";
import {
  noGeocoder,
  type Answer,
  type Found,
  type Geocoder,
} from "../../src/jobs/places";
import {
  MAX_QUESTIONS,
  refreshAfter,
  refreshPlaces,
  throttledSignIns,
  type AsCaller,
} from "../../src/jobs/refresh";
import { appRouter } from "../../src/router";
import {
  REQUEST_ID,
  appDb,
  identity,
  member,
  outcome,
  ownerDb,
  quietReporter,
  world,
  type World,
} from "../helpers";

const owner = ownerDb();
const app = appDb({ max: 4 });
let w: World;

beforeEach(async () => {
  w = await world(owner);
});
afterEach(async () => {
  await w.cleanup();
});
afterAll(async () => {
  await app.$client.end();
  await owner.$client.end();
});

// A transaction as a new admin of `company`, under the wall.
async function asAdminOf(company: "a" | "b"): Promise<AsCaller> {
  const admin = await member(owner, w, company, "admin", { label: "refresh" });
  return (body) =>
    inCallerTransaction(app, admin.who, (tx) => body(tx), PROTECTED_TIMEOUTS);
}

const DAY = 24 * 60 * 60_000;
const NOW = new Date("2026-12-14T15:00:00.000Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);

const MOVED: Found = {
  placeId: "ChIJ-again",
  address: "1 Main St",
  lat: 41.9,
  lng: -71.5,
  exact: true,
  ambiguous: false,
};

// The same answer to every question, or one to a place's id and another to an address. Keeps
// what it was asked, in order.
function geocoderAnswering(found: Answer, atAddress: Answer = found) {
  const asked: string[] = [];
  const geocoder: Geocoder = {
    configured: true,
    byAddress: (address) => {
      asked.push(address);
      return Promise.resolve(atAddress);
    },
    byPlaceId: (id) => {
      asked.push(id);
      return Promise.resolve(found);
    },
  };
  return { geocoder, asked };
}

async function placeIn(
  company: "a" | "b",
  source: "google" | "pasted" | "phone",
  locatedAt: Date,
) {
  const [row] = await owner
    .insert(jobs)
    .values({
      companyId: w[company].companyId,
      customerId: w[company].customerId,
      name: `${source} ${locatedAt.toISOString()}`,
      address: "1 Main St",
      locationLat: 41.8,
      locationLng: -71.4,
      locationRadiusM: 250,
      locationSource: source,
      locatedAt,
      placeId: source === "google" ? `ChIJ-${crypto.randomUUID()}` : null,
    })
    .returning({ id: jobs.id, placeId: jobs.placeId });
  return row!;
}

// Jobs with an address and no location, their ids in order.
async function unplaced(
  count = 1,
  status: "open" | "complete" | "archived" = "open",
): Promise<string[]> {
  const rows = await owner
    .insert(jobs)
    .values(
      Array.from({ length: count }, () => ({
        companyId: w.a.companyId,
        customerId: w.a.customerId,
        name: "No location",
        address: "7 Lost Rd",
        status,
      })),
    )
    .returning({ id: jobs.id });
  return rows.map((row) => row.id).sort();
}

// The job under an id that comes after every other, so a run reads it last.
async function readLast(id: string): Promise<string> {
  const last = `ffffffff-ffff-4fff-bfff-${crypto.randomUUID().slice(24)}`;
  await owner.update(jobs).set({ id: last }).where(eq(jobs.id, id));
  return last;
}

const rowOf = async (id: string) =>
  (
    await owner
      .select({
        lat: jobs.locationLat,
        lng: jobs.locationLng,
        radiusM: jobs.locationRadiusM,
        source: jobs.locationSource,
        placeId: jobs.placeId,
        locatedAt: jobs.locatedAt,
        address: jobs.address,
      })
      .from(jobs)
      .where(eq(jobs.id, id))
  )[0]!;

describe("refreshPlaces", () => {
  it("reads a place again at 25 days and leaves one of 24 days alone", async () => {
    const due = await placeIn("a", "google", daysAgo(25));
    const fresh = await placeIn("a", "google", daysAgo(24));
    const { geocoder, asked } = geocoderAnswering(MOVED);
    expect(await refreshPlaces(await asAdminOf("a"), geocoder, NOW)).toEqual({
      asked: 1,
      refreshed: 1,
      cleared: 0,
    });
    expect(asked).toEqual([due.placeId]);
    expect(await rowOf(due.id)).toMatchObject({
      lat: 41.9,
      lng: -71.5,
      radiusM: 250,
      placeId: "ChIJ-again",
      locatedAt: NOW,
    });
    expect(await rowOf(fresh.id)).toMatchObject({ lat: 41.8, locatedAt: daysAgo(24) });
  });

  it("clears the coordinates of a place past 30 days that cannot be read again, and keeps its id and address", async () => {
    const old = await placeIn("a", "google", daysAgo(31));
    const recent = await placeIn("a", "google", daysAgo(26));
    const { geocoder } = geocoderAnswering(null);
    expect(await refreshPlaces(await asAdminOf("a"), geocoder, NOW)).toEqual({
      asked: 4,
      refreshed: 0,
      cleared: 1,
    });
    expect(await rowOf(old.id)).toEqual({
      lat: null,
      lng: null,
      radiusM: null,
      source: "google",
      placeId: old.placeId,
      locatedAt: null,
      address: "1 Main St",
    });
    // Not yet 30 days: kept until it is, and asked again next time.
    expect(await rowOf(recent.id)).toMatchObject({ lat: 41.8, locatedAt: daysAgo(26) });
    // A cleared place is not served: the job reads as having no location.
    const admin = await member(owner, w, "a", "admin");
    const listed = await createCallerFactory(appRouter)(
      createContext({
        directory: localDirectory,
        db: app,
        identity: admin.who,
        reporter: quietReporter,
        requestId: REQUEST_ID,
      }),
    ).job.list();
    expect(listed.find((j) => j.id === old.id)?.location).toBeNull();
  });

  it("brings a dropped place back once Google answers", async () => {
    const old = await placeIn("a", "google", daysAgo(31));
    const run = await asAdminOf("a");
    // No answer on day 31: the place goes, and its address is not asked about in its stead.
    const silent = geocoderAnswering("no_answer");
    expect(await refreshPlaces(run, silent.geocoder, NOW)).toEqual({
      asked: 1,
      refreshed: 0,
      cleared: 1,
    });
    expect(silent.asked).toEqual([old.placeId]);
    const later = new Date(NOW.getTime() + 60 * 60_000);
    const again = geocoderAnswering(MOVED);
    expect(await refreshPlaces(run, again.geocoder, later)).toEqual({
      asked: 1,
      refreshed: 1,
      cleared: 0,
    });
    expect(again.asked).toEqual([old.placeId]);
    expect(await rowOf(old.id)).toEqual({
      lat: 41.9,
      lng: -71.5,
      radiusM: JOBSITE_RADIUS_M,
      source: "google",
      placeId: "ChIJ-again",
      locatedAt: later,
      address: "1 Main St",
    });
  });

  it("asks by the address where Google no longer knows the place's id, and keeps its circle", async () => {
    const due = await placeIn("a", "google", daysAgo(26));
    await owner.update(jobs).set({ locationRadiusM: 400 }).where(eq(jobs.id, due.id));
    const { geocoder, asked } = geocoderAnswering(null, MOVED);
    expect(await refreshPlaces(await asAdminOf("a"), geocoder, NOW)).toEqual({
      asked: 2,
      refreshed: 1,
      cleared: 0,
    });
    expect(asked).toEqual([due.placeId, "1 Main St"]);
    expect(await rowOf(due.id)).toMatchObject({
      lat: 41.9,
      radiusM: 400,
      placeId: "ChIJ-again",
      locatedAt: NOW,
    });
  });

  it("finds a job that never had a location by its address, and leaves an approximate or an ambiguous match to a save", async () => {
    const [id] = await unplaced();
    const run = await asAdminOf("a");
    const inDays = (days: number) => new Date(NOW.getTime() + days * DAY);
    for (const [days, doubt] of [
      [0, { exact: false }],
      [25, { ambiguous: true }],
    ] as const) {
      const { geocoder } = geocoderAnswering(null, { ...MOVED, ...doubt });
      expect(await refreshPlaces(run, geocoder, inDays(days))).toEqual({
        asked: 1,
        refreshed: 0,
        cleared: 0,
      });
      expect(await rowOf(id!)).toMatchObject({ lat: null, radiusM: null, source: null });
    }
    const later = inDays(50);
    const exact = geocoderAnswering(null, MOVED);
    expect(await refreshPlaces(run, exact.geocoder, later)).toEqual({
      asked: 1,
      refreshed: 1,
      cleared: 0,
    });
    expect(await rowOf(id!)).toEqual({
      lat: 41.9,
      lng: -71.5,
      radiusM: JOBSITE_RADIUS_M,
      source: "google",
      placeId: "ChIJ-again",
      locatedAt: later,
      address: "7 Lost Rd",
    });
  });

  it("asks again about an address that is not found after 25 days, and at once when there was no answer", async () => {
    const [id] = await unplaced();
    const run = await asAdminOf("a");
    const silent = geocoderAnswering("no_answer");
    await refreshPlaces(run, silent.geocoder, NOW);
    await refreshPlaces(run, silent.geocoder, NOW);
    expect(silent.asked).toEqual(["7 Lost Rd", "7 Lost Rd"]);
    const { geocoder, asked } = geocoderAnswering(null);
    const inDays = (days: number) => new Date(NOW.getTime() + days * DAY);
    for (const [days, times] of [
      [0, 1],
      [1, 1],
      [24, 1],
      [25, 2],
      [49, 2],
    ] as const) {
      await refreshPlaces(run, geocoder, inDays(days));
      expect(asked).toHaveLength(times);
    }
    expect(await rowOf(id!)).toMatchObject({ lat: null, radiusM: null, source: null });
  });

  it("looks a finished job up, which can still be clocked into, and an archived one only once it is reopened", async () => {
    const [archived] = await unplaced(1, "archived");
    const [complete] = await unplaced(1, "complete");
    const run = await asAdminOf("a");
    const { geocoder } = geocoderAnswering(MOVED);
    const one = { asked: 1, refreshed: 1, cleared: 0 };
    expect(await refreshPlaces(run, geocoder, NOW)).toEqual(one);
    expect(await rowOf(archived!)).toMatchObject({ lat: null });
    expect(await rowOf(complete!)).toMatchObject({ lat: 41.9 });
    await owner.update(jobs).set({ status: "open" }).where(eq(jobs.id, archived!));
    expect(await refreshPlaces(run, geocoder, NOW)).toEqual(one);
    expect(await rowOf(archived!)).toMatchObject({ lat: 41.9 });
  });

  it("asks and marks nothing with no key, and clears what is past 30 days", async () => {
    const old = await placeIn("a", "google", daysAgo(31));
    const [id] = await unplaced();
    expect(await refreshPlaces(await asAdminOf("a"), noGeocoder, NOW)).toEqual({
      asked: 0,
      refreshed: 0,
      cleared: 1,
    });
    expect(await rowOf(old.id)).toMatchObject({ lat: null, locatedAt: null });
    expect(await rowOf(id!)).toMatchObject({ lat: null, locatedAt: null });
  });

  it("stops asking once three questions in a row get no answer, and still clears what is past 30 days", async () => {
    const ids = await unplaced(7);
    const old = await placeIn("a", "google", daysAgo(31));
    const last = await readLast(old.id);
    const answers: Answer[] = ["no_answer", "no_answer", MOVED, "no_answer"];
    const { geocoder } = geocoderAnswering("no_answer");
    const inTurn: Geocoder = {
      ...geocoder,
      byAddress: () => Promise.resolve(answers.shift() ?? "no_answer"),
    };
    expect(await refreshPlaces(await asAdminOf("a"), inTurn, NOW)).toEqual({
      asked: 6,
      refreshed: 1,
      cleared: 1,
    });
    expect(await rowOf(ids[2]!)).toMatchObject({ lat: 41.9 });
    expect(await rowOf(last)).toMatchObject({ lat: null, locatedAt: null });
  });

  it("asks a bounded number of questions in a run, and leaves the rest as they are to the next", async () => {
    await unplaced(MAX_QUESTIONS);
    const old = await placeIn("a", "google", daysAgo(31));
    const last = await readLast(old.id);
    await owner.update(jobs).set({ locationRadiusM: 400 }).where(eq(jobs.id, last));
    const run = await asAdminOf("a");
    const { geocoder } = geocoderAnswering(MOVED, null);
    const counts = (asked: number, refreshed = 0) => ({ asked, refreshed, cleared: 0 });
    expect(await refreshPlaces(run, geocoder, NOW)).toEqual(counts(MAX_QUESTIONS));
    expect(await rowOf(last)).toMatchObject({ lat: 41.8, radiusM: 400 });
    expect(await refreshPlaces(run, geocoder, NOW)).toEqual(counts(1, 1));
    expect(await rowOf(last)).toMatchObject({ lat: 41.9, radiusM: 400, locatedAt: NOW });
    expect(await refreshPlaces(run, geocoder, NOW)).toEqual(counts(0));
  });

  it("keeps a place set from the phone, and says nothing of an address changed, while Google is asked about a job with none", async () => {
    const run = await asAdminOf("a");
    for (const answer of [MOVED, null]) {
      const [pinned, moved] = await unplaced(2);
      const { geocoder } = geocoderAnswering(null);
      const slow: Geocoder = {
        ...geocoder,
        byAddress: async () => {
          await owner
            .update(jobs)
            .set({
              locationLat: 42.1,
              locationLng: -71.1,
              locationRadiusM: 300,
              locationSource: "phone",
              locatedAt: daysAgo(0),
            })
            .where(eq(jobs.id, pinned!));
          await owner
            .update(jobs)
            .set({ address: "9 Oak St" })
            .where(eq(jobs.id, moved!));
          return answer;
        },
      };
      expect(await refreshPlaces(run, slow, NOW)).toEqual({
        asked: 2,
        refreshed: 0,
        cleared: 0,
      });
      expect(await rowOf(pinned!)).toMatchObject({
        lat: 42.1,
        radiusM: 300,
        source: "phone",
        placeId: null,
      });
      // Its new address is due as if nothing had been asked.
      expect(await rowOf(moved!)).toMatchObject({
        lat: null,
        address: "9 Oak St",
        locatedAt: null,
      });
      await owner.delete(jobs).where(eq(jobs.companyId, w.a.companyId));
    }
  });

  it("never expires a pasted or a phone location", async () => {
    const pasted = await placeIn("a", "pasted", daysAgo(90));
    const phone = await placeIn("a", "phone", daysAgo(90));
    const { geocoder, asked } = geocoderAnswering(null);
    await refreshPlaces(await asAdminOf("a"), geocoder, NOW);
    expect(asked).toEqual([]);
    expect(await rowOf(pasted.id)).toMatchObject({ lat: 41.8, source: "pasted" });
    expect(await rowOf(phone.id)).toMatchObject({ lat: 41.8, source: "phone" });
  });

  it("sees only its own company", async () => {
    const other = await placeIn("b", "google", daysAgo(31));
    const { geocoder } = geocoderAnswering(null);
    await refreshPlaces(await asAdminOf("a"), geocoder, NOW);
    expect(await rowOf(other.id)).toMatchObject({ lat: 41.8 });
  });

  // A save that lands while Google is being asked: between the refresh's read and its write.
  function geocoderSavingMeanwhile(found: Found | null, save: () => Promise<unknown>) {
    const geocoder: Geocoder = {
      configured: true,
      byAddress: () => Promise.resolve(found),
      byPlaceId: async () => {
        await save();
        return found;
      },
    };
    return geocoder;
  }

  it("keeps an office save with a pasted location that lands while Google is asked", async () => {
    const due = await placeIn("a", "google", daysAgo(26));
    // The time of the place before it, so only where it comes from says that it is another.
    const saved = daysAgo(26);
    const geocoder = geocoderSavingMeanwhile(MOVED, () =>
      owner
        .update(jobs)
        .set({
          locationLat: 42.1,
          locationLng: -71.1,
          locationRadiusM: 300,
          locationSource: "pasted",
          locatedAt: saved,
          placeId: null,
        })
        .where(eq(jobs.id, due.id)),
    );
    expect(await refreshPlaces(await asAdminOf("a"), geocoder, NOW)).toEqual({
      asked: 1,
      refreshed: 0,
      cleared: 0,
    });
    expect(await rowOf(due.id)).toMatchObject({
      lat: 42.1,
      lng: -71.1,
      radiusM: 300,
      source: "pasted",
      placeId: null,
      locatedAt: saved,
    });
  });

  it("leaves a clearing that lands while Google is asked cleared", async () => {
    const due = await placeIn("a", "google", daysAgo(26));
    const geocoder = geocoderSavingMeanwhile(MOVED, () =>
      owner
        .update(jobs)
        .set({
          locationLat: null,
          locationLng: null,
          locationRadiusM: null,
          locationSource: null,
          locatedAt: null,
          placeId: null,
        })
        .where(eq(jobs.id, due.id)),
    );
    expect(await refreshPlaces(await asAdminOf("a"), geocoder, NOW)).toEqual({
      asked: 1,
      refreshed: 0,
      cleared: 0,
    });
    expect(await rowOf(due.id)).toMatchObject({
      lat: null,
      lng: null,
      radiusM: null,
      source: null,
      locatedAt: null,
    });
  });

  it("keeps what a save found, or another run cleared, for the same address while Google is asked", async () => {
    const run = await asAdminOf("a");
    const nothing = { asked: 1, refreshed: 0, cleared: 0 };
    const found = await placeIn("a", "google", daysAgo(26));
    const saved = { placeId: "ChIJ-saved", locatedAt: daysAgo(0) };
    const saving = geocoderSavingMeanwhile(MOVED, () =>
      owner
        .update(jobs)
        .set({ locationLat: 42.1, locationLng: -71.1, ...saved })
        .where(eq(jobs.id, found.id)),
    );
    expect(await refreshPlaces(run, saving, NOW)).toEqual(nothing);
    expect(await rowOf(found.id)).toMatchObject({ lat: 42.1, lng: -71.1, ...saved });
    // Coordinates that had no time: once cleared, nothing else of the row is different.
    const untimed = await placeIn("a", "google", daysAgo(26));
    await owner.update(jobs).set({ locatedAt: null }).where(eq(jobs.id, untimed.id));
    const clearing = geocoderSavingMeanwhile(MOVED, () =>
      owner
        .update(jobs)
        .set({ locationLat: null, locationLng: null, locationRadiusM: null })
        .where(eq(jobs.id, untimed.id)),
    );
    expect(await refreshPlaces(run, clearing, NOW)).toEqual(nothing);
    expect(await rowOf(untimed.id)).toMatchObject({ lat: null, locatedAt: null });
  });

  it("takes a google place with coordinates and no time read as due: read again, or cleared", async () => {
    const found = await placeIn("a", "google", daysAgo(1));
    const lost = await placeIn("a", "google", daysAgo(1));
    await owner.update(jobs).set({ locatedAt: null }).where(eq(jobs.id, found.id));
    await owner.update(jobs).set({ locatedAt: null }).where(eq(jobs.id, lost.id));
    const geocoder: Geocoder = {
      configured: true,
      byAddress: () => Promise.resolve(null),
      byPlaceId: (id) => Promise.resolve(id === found.placeId ? MOVED : null),
    };
    expect(await refreshPlaces(await asAdminOf("a"), geocoder, NOW)).toEqual({
      asked: 3,
      refreshed: 1,
      cleared: 1,
    });
    expect(await rowOf(found.id)).toMatchObject({ lat: 41.9, locatedAt: NOW });
    expect(await rowOf(lost.id)).toMatchObject({
      lat: null,
      radiusM: null,
      locatedAt: null,
      placeId: lost.placeId,
    });
  });

  it("asks about the due places in the order of their ids", async () => {
    // Inserted highest id first, so the table's own order is not the ids'.
    const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()].sort();
    for (const id of [...ids].reverse()) {
      await owner.insert(jobs).values({
        id,
        companyId: w.a.companyId,
        customerId: w.a.customerId,
        name: `ordered ${id}`,
        locationLat: 41.8,
        locationLng: -71.4,
        locationRadiusM: 250,
        locationSource: "google",
        locatedAt: daysAgo(26),
        placeId: `ChIJ-${id}`,
      });
    }
    const { geocoder, asked } = geocoderAnswering(MOVED);
    await refreshPlaces(await asAdminOf("a"), geocoder, NOW);
    expect(asked).toEqual(ids.map((id) => `ChIJ-${id}`));
  });

  it("does not ask about an archived job again, and clears its place past 30 days", async () => {
    const aging = await placeIn("a", "google", daysAgo(26));
    const aged = await placeIn("a", "google", daysAgo(31));
    for (const id of [aging.id, aged.id]) {
      await owner.update(jobs).set({ status: "archived" }).where(eq(jobs.id, id));
    }
    const { geocoder, asked } = geocoderAnswering(MOVED);
    expect(await refreshPlaces(await asAdminOf("a"), geocoder, NOW)).toEqual({
      asked: 0,
      refreshed: 0,
      cleared: 1,
    });
    expect(asked).toEqual([]);
    expect(await rowOf(aging.id)).toMatchObject({ lat: 41.8, locatedAt: daysAgo(26) });
    expect(await rowOf(aged.id)).toMatchObject({ lat: null, locatedAt: null });
  });
});

describe("after an admin's read", () => {
  it("is scheduled for after job.list answers, and runs as that admin", async () => {
    const admin = await member(owner, w, "a", "admin");
    const due = await placeIn("a", "google", new Date(Date.now() - 31 * DAY));
    const scheduled: (() => Promise<void>)[] = [];
    const api = createCallerFactory(appRouter)(
      createContext({
        directory: localDirectory,
        db: app,
        identity: admin.who,
        reporter: quietReporter,
        requestId: REQUEST_ID,
        geocoder: geocoderAnswering(null).geocoder,
        later: (work) => scheduled.push(work),
      }),
    );
    const listed = await api.job.list();
    // The answer went out before anything ran: the row still holds its coordinates, and
    // past 30 days they were not served.
    expect(listed.find((j) => j.id === due.id)?.location).toBeNull();
    expect(await rowOf(due.id)).toMatchObject({ lat: 41.8 });
    expect(scheduled).toHaveLength(1);
    // What it did is one line of the log, by its numbers alone.
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await scheduled[0]!();
    const lines = log.mock.calls.map(([line]) => JSON.parse(String(line)) as unknown);
    log.mockRestore();
    expect(lines).toEqual([
      { trader_places: { requestId: REQUEST_ID, asked: 2, refreshed: 0, cleared: 1 } },
    ]);
    expect(await rowOf(due.id)).toMatchObject({ lat: null });
    // Once an hour per sign-in: the next read schedules nothing.
    await api.shift.week({ weekStart: "2026-12-14" });
    expect(scheduled).toHaveLength(1);
  });

  const apiFor = (
    who: unknown,
    scheduled: (() => Promise<void>)[],
    closed: { companyId: string; allowed: string[] } | null = null,
  ) =>
    createCallerFactory(appRouter)(
      createContext({
        directory: localDirectory,
        db: app,
        identity: who,
        reporter: quietReporter,
        requestId: REQUEST_ID,
        geocoder: geocoderAnswering(MOVED).geocoder,
        later: (work) => scheduled.push(work),
        closed,
      }),
    );

  it("schedules nothing for a refused call, or one that failed", async () => {
    const worker = await member(owner, w, "a", "worker");
    const admin = await member(owner, w, "a", "admin");
    const scheduled: (() => Promise<void>)[] = [];
    expect(await outcome(apiFor(worker.who, scheduled).job.list())).toBe("FORBIDDEN");
    expect(
      await outcome(apiFor(admin.who, scheduled).shift.week({ weekStart: "not a day" })),
    ).toBe("BAD_REQUEST");
    expect(scheduled).toEqual([]);
  });

  it("schedules nothing for the Demo company's reads", async () => {
    const admin = await member(owner, w, "a", "admin");
    const due = await placeIn("a", "google", new Date(Date.now() - 26 * DAY));
    const scheduled: (() => Promise<void>)[] = [];
    const api = apiFor(admin.who, scheduled, { companyId: w.a.companyId, allowed: [] });
    await api.job.list();
    await api.overview.today();
    expect(scheduled).toEqual([]);
    expect(await rowOf(due.id)).toMatchObject({ lat: 41.8 });
  });

  it("forgets a sign-in's last run once its hour is over", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      // A day on from every other test's sign-in in this file.
      const start = Date.now() + DAY;
      vi.setSystemTime(start);
      const ctx = (subject: string) =>
        createContext({
          directory: localDirectory,
          db: app,
          identity: identity(subject, `${subject}@co.test`),
          reporter: quietReporter,
          requestId: REQUEST_ID,
        });
      // Only its company is read of the caller here.
      const user = { companyId: w.a.companyId } as AppUser;
      for (let i = 0; i < 50; i += 1) refreshAfter(ctx(`sub-throttle-${i}`), user);
      expect(throttledSignIns()).toBeGreaterThanOrEqual(50);
      vi.setSystemTime(start + 60 * 60_000 + 1);
      refreshAfter(ctx("sub-throttle-late"), user);
      expect(throttledSignIns()).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
