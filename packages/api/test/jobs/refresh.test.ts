// Google's 30 days, with a clock passed in: a place read 25 days ago is read again by its
// id; one older than 30 days that cannot be read again loses its coordinates and radius,
// its id and address kept; pasted and phone locations never expire. Run as an admin under
// the wall, after that admin's read has answered.
import { jobs } from "@trader/db/schema";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createContext } from "../../src/core/context";
import { localDirectory } from "../../src/core/identity";
import type { AppUser } from "../../src/core/resolve-user";
import {
  createCallerFactory,
  inCallerTransaction,
  PROTECTED_TIMEOUTS,
} from "../../src/core/trpc";
import type { Found, Geocoder } from "../../src/jobs/places";
import {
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
};

function geocoderAnswering(found: Found | null) {
  const asked: string[] = [];
  const geocoder: Geocoder = {
    configured: true,
    byAddress: () => Promise.resolve(found),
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
    const saved = daysAgo(0);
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
    await scheduled[0]!();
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
