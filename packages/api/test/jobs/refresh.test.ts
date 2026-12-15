// Google's 30 days, with a clock passed in: a place read 25 days ago is read again by its
// id; one older than 30 days that cannot be read again loses its coordinates and radius,
// its id and address kept; pasted and phone locations never expire. Run as an admin under
// the wall, after that admin's read has answered.
import { jobs } from "@trader/db/schema";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import { createContext } from "../../src/core/context";
import { localDirectory } from "../../src/core/identity";
import {
  createCallerFactory,
  inCallerTransaction,
  PROTECTED_TIMEOUTS,
} from "../../src/core/trpc";
import type { Found, Geocoder } from "../../src/jobs/places";
import { refreshPlaces, type AsCaller } from "../../src/jobs/refresh";
import { appRouter } from "../../src/router";
import {
  REQUEST_ID,
  appDb,
  member,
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
});
