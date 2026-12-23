// A jobsite's place: Google's Geocoding asked by the server (a stubbed fetch, never Google),
// what job.create and job.update keep of it and answer, the office's 100 m floor, and where
// each location came from. No test calls Google.
import { jobs } from "@trader/db/schema";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import { JOBSITE_RADIUS_M } from "../../src/contract/limits";
import { pinUrl } from "../../src/contract/places";
import { createContext } from "../../src/core/context";
import { localDirectory } from "../../src/core/identity";
import { createCallerFactory } from "../../src/core/trpc";
import {
  GEOCODE_URL,
  LOOKUP_TIMEOUT_MS,
  createGoogleGeocoder,
  noGeocoder,
  type Found,
  type Geocoder,
} from "../../src/jobs/places";
import { appRouter } from "../../src/router";
import {
  REQUEST_ID,
  appDb,
  member,
  outcome,
  ownerDb,
  quietReporter,
  uuidv7,
  world,
  type World,
} from "../helpers";

// --- The Geocoding client, over a stubbed fetch ---------------------------------------

const KEY = "test-key-not-a-real-one";

function answering(body: unknown, status = 200) {
  const asked: URL[] = [];
  const stub = ((input: URL) => {
    asked.push(new URL(String(input)));
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  }) as unknown as typeof fetch;
  return { stub, asked };
}

const result = (o: { type?: string; partial?: boolean } = {}) => ({
  formatted_address: "1 Main St, Providence, RI 02903, USA",
  place_id: "ChIJ-test-place",
  ...(o.partial !== undefined && { partial_match: o.partial }),
  geometry: {
    location: { lat: 41.824, lng: -71.4128 },
    location_type: o.type ?? "ROOFTOP",
  },
});

describe("the Geocoding client", () => {
  it("asks by address with the key, and takes a rooftop as exact", async () => {
    const { stub, asked } = answering({ status: "OK", results: [result()] });
    const found = await createGoogleGeocoder({ key: KEY, fetch: stub }).byAddress(
      "1 Main St, Providence",
    );
    expect(found).toEqual({
      placeId: "ChIJ-test-place",
      address: "1 Main St, Providence, RI 02903, USA",
      lat: 41.824,
      lng: -71.4128,
      exact: true,
    });
    expect(`${asked[0]!.origin}${asked[0]!.pathname}`).toBe(GEOCODE_URL);
    expect(asked[0]!.searchParams.get("address")).toBe("1 Main St, Providence");
    expect(asked[0]!.searchParams.get("key")).toBe(KEY);
  });

  it("takes anything but a rooftop, or a partial match, as approximate", async () => {
    for (const o of [
      { type: "APPROXIMATE" },
      { type: "GEOMETRIC_CENTER" },
      { partial: true },
    ]) {
      const { stub } = answering({ status: "OK", results: [result(o)] });
      const found = await createGoogleGeocoder({ key: KEY, fetch: stub }).byAddress("x");
      expect(found?.exact).toBe(false);
    }
  });

  it("asks by a place's id", async () => {
    const { stub, asked } = answering({ status: "OK", results: [result()] });
    const found = await createGoogleGeocoder({ key: KEY, fetch: stub }).byPlaceId(
      "ChIJ-test-place",
    );
    expect(found?.placeId).toBe("ChIJ-test-place");
    expect(asked[0]!.searchParams.get("place_id")).toBe("ChIJ-test-place");
    expect(asked[0]!.searchParams.has("address")).toBe(false);
  });

  it("finds nothing on no result, a refusal, an HTTP failure or an unreadable answer", async () => {
    for (const [body, status] of [
      [{ status: "ZERO_RESULTS", results: [] }, 200],
      [{ status: "REQUEST_DENIED", error_message: "no", results: [] }, 200],
      [{ status: "OVER_QUERY_LIMIT", results: [] }, 200],
      [{ status: "UNKNOWN_ERROR", results: [result()] }, 200],
      [{ status: "OK", results: [] }, 200],
      [{ status: "OK", results: [{ formatted_address: "x" }] }, 200],
      ["oops", 500],
    ] as const) {
      const { stub } = answering(body, status);
      expect(
        await createGoogleGeocoder({ key: KEY, fetch: stub }).byAddress("x"),
      ).toBeNull();
    }
  });

  it("gives up after its timeout, and on a network failure", async () => {
    const hanging = ((_: URL, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
      })) as unknown as typeof fetch;
    // Three seconds unless a test says otherwise; this one waits 50 ms.
    expect(LOOKUP_TIMEOUT_MS).toBe(3_000);
    const started = Date.now();
    expect(
      await createGoogleGeocoder({ key: KEY, fetch: hanging, timeoutMs: 50 }).byAddress(
        "x",
      ),
    ).toBeNull();
    expect(Date.now() - started).toBeLessThan(2_000);
    const down = (() =>
      Promise.reject(new TypeError("fetch failed"))) as unknown as typeof fetch;
    expect(
      await createGoogleGeocoder({ key: KEY, fetch: down }).byAddress("x"),
    ).toBeNull();
  });

  it("asks nothing with no key", async () => {
    expect(noGeocoder.configured).toBe(false);
    expect(await noGeocoder.byAddress("1 Main St")).toBeNull();
  });

  it("links to Google's own map at the pair", () => {
    expect(pinUrl(41.824, -71.4128)).toBe(
      "https://www.google.com/maps/search/?api=1&query=41.824%2C-71.4128",
    );
  });
});

// --- job.create and job.update with a stubbed geocoder --------------------------------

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

const FOUND: Found = {
  placeId: "ChIJ-found",
  address: "1 Main St, Providence, RI 02903, USA",
  lat: 41.824,
  lng: -71.4128,
  exact: true,
};

// A geocoder that answers `found` to every address and counts what it was asked.
function stubGeocoder(found: Found | null, configured = true) {
  const asked: string[] = [];
  const geocoder: Geocoder = {
    configured,
    byAddress: (address) => {
      asked.push(address);
      return Promise.resolve(found);
    },
    byPlaceId: () => Promise.resolve(found),
  };
  return { geocoder, asked };
}

const jobApi = (who: unknown, geocoder: Geocoder) =>
  createCallerFactory(appRouter)(
    createContext({
      directory: localDirectory,
      db: app,
      identity: who,
      reporter: quietReporter,
      requestId: REQUEST_ID,
      geocoder,
    }),
  ).job;

const stored = async (id: string) =>
  (
    await owner
      .select({
        lat: jobs.locationLat,
        lng: jobs.locationLng,
        radiusM: jobs.locationRadiusM,
        source: jobs.locationSource,
        placeId: jobs.placeId,
        locatedAt: jobs.locatedAt,
      })
      .from(jobs)
      .where(eq(jobs.id, id))
  )[0]!;

describe("a typed address, looked up", () => {
  it("keeps an exact match as Google's, with its place id, and answers it", async () => {
    const admin = await member(owner, w, "a", "admin");
    const { geocoder, asked } = stubGeocoder(FOUND);
    const answer = await jobApi(admin.who, geocoder).create({
      id: uuidv7(),
      customerId: w.a.customerId,
      name: "Porch",
      address: "1 Main St, Providence",
    });
    expect(asked).toEqual(["1 Main St, Providence"]);
    expect(answer).toMatchObject({
      result: "created",
      lookup: {
        outcome: "found",
        address: FOUND.address,
        exact: true,
        lat: FOUND.lat,
        lng: FOUND.lng,
      },
      job: {
        address: "1 Main St, Providence",
        location: { lat: FOUND.lat, lng: FOUND.lng, radiusM: JOBSITE_RADIUS_M },
        locationSource: "google",
      },
    });
    if (answer.result !== "created") throw new Error("unreachable");
    const row = await stored(answer.job.id);
    expect(row).toMatchObject({ source: "google", placeId: "ChIJ-found" });
    expect(row.locatedAt).toBeInstanceOf(Date);
  });

  it("answers an approximate match as approximate, with the radius typed", async () => {
    const admin = await member(owner, w, "a", "admin");
    const { geocoder } = stubGeocoder({ ...FOUND, exact: false });
    const answer = await jobApi(admin.who, geocoder).create({
      id: uuidv7(),
      customerId: w.a.customerId,
      name: "Barn",
      address: "Main St",
      radiusM: 400,
    });
    expect(answer).toMatchObject({
      lookup: { outcome: "found", exact: false },
      job: { location: { radiusM: 400 } },
    });
  });

  it("saves as before when nothing is found, or when no key is set, and says so", async () => {
    const admin = await member(owner, w, "a", "admin");
    for (const geocoder of [stubGeocoder(null).geocoder, noGeocoder]) {
      const answer = await jobApi(admin.who, geocoder).create({
        id: uuidv7(),
        customerId: w.a.customerId,
        name: "Nowhere",
        address: "Nowhere at all",
      });
      expect(answer).toMatchObject({
        result: "created",
        lookup: { outcome: "not_found" },
        job: { address: "Nowhere at all", location: null, locationSource: null },
      });
    }
  });

  it("asks nothing when a location is pasted or no address is typed", async () => {
    const admin = await member(owner, w, "a", "admin");
    const { geocoder, asked } = stubGeocoder(FOUND);
    const pasted = await jobApi(admin.who, geocoder).create({
      id: uuidv7(),
      customerId: w.a.customerId,
      name: "Pasted",
      address: "1 Main St",
      location: { lat: 41.8, lng: -71.4, radiusM: 150 },
    });
    expect(pasted).toMatchObject({
      lookup: null,
      job: {
        locationSource: "pasted",
        location: { lat: 41.8, lng: -71.4, radiusM: 150 },
      },
    });
    const bare = await jobApi(admin.who, geocoder).create({
      id: uuidv7(),
      customerId: w.a.customerId,
      name: "Bare",
    });
    expect(bare).toMatchObject({ lookup: null, job: { location: null } });
    expect(asked).toEqual([]);
  });

  it("asks nothing for a caller who is not an admin", async () => {
    const worker = await member(owner, w, "a", "worker");
    const { geocoder, asked } = stubGeocoder(FOUND);
    expect(
      await outcome(
        jobApi(worker.who, geocoder).create({
          id: uuidv7(),
          customerId: w.a.customerId,
          name: "Not mine",
          address: "1 Main St",
        }),
      ),
    ).toBe("FORBIDDEN");
    expect(asked).toEqual([]);
  });

  it("asks nothing for a caller with no identity: refused first", async () => {
    const { geocoder, asked } = stubGeocoder(FOUND);
    expect(
      await outcome(
        jobApi(null, geocoder).create({
          id: uuidv7(),
          customerId: w.a.customerId,
          name: "Nobody's",
          address: "1 Main St",
        }),
      ),
    ).toBe("UNAUTHORIZED");
    expect(asked).toEqual([]);
  });

  it("asks nothing for the Demo company: saved with no location, and said not found", async () => {
    const admin = await member(owner, w, "a", "admin");
    const { geocoder, asked } = stubGeocoder(FOUND);
    const api = createCallerFactory(appRouter)(
      createContext({
        directory: localDirectory,
        db: app,
        identity: admin.who,
        reporter: quietReporter,
        requestId: REQUEST_ID,
        geocoder,
        closed: { companyId: w.a.companyId, allowed: [] },
      }),
    ).job;
    const made = await api.create({
      id: uuidv7(),
      customerId: w.a.customerId,
      name: "Demo porch",
      address: "1 Main St",
    });
    expect(made).toMatchObject({
      result: "created",
      lookup: { outcome: "not_found" },
      job: { location: null, locationSource: null },
    });
    if (made.result !== "created") throw new Error("unreachable");
    const updated = await api.update({
      jobId: made.job.id,
      customerId: w.a.customerId,
      name: "Demo porch",
      address: "2 Main St",
      location: null,
    });
    expect(updated).toMatchObject({
      result: "updated",
      lookup: { outcome: "not_found" },
      job: { location: null },
    });
    expect(asked).toEqual([]);
    // Another company on the same host is asked as before.
    const other = await member(owner, w, "b", "admin");
    const theirs = await createCallerFactory(appRouter)(
      createContext({
        directory: localDirectory,
        db: app,
        identity: other.who,
        reporter: quietReporter,
        requestId: REQUEST_ID,
        geocoder,
        closed: { companyId: w.a.companyId, allowed: [] },
      }),
    ).job.create({
      id: uuidv7(),
      customerId: w.b.customerId,
      name: "Real porch",
      address: "3 Main St",
    });
    expect(theirs).toMatchObject({ lookup: { outcome: "found" } });
    expect(asked).toEqual(["3 Main St"]);
  });

  it("answers a resend of a looked-up job as its duplicate", async () => {
    const admin = await member(owner, w, "a", "admin");
    const { geocoder } = stubGeocoder(FOUND);
    const sent = {
      id: uuidv7(),
      customerId: w.a.customerId,
      name: "Twice",
      address: "1 Main St",
    };
    expect((await jobApi(admin.who, geocoder).create(sent)).result).toBe("created");
    expect((await jobApi(admin.who, geocoder).create(sent)).result).toBe("duplicate");
  });

  it("keeps Google's location and its source when an update sends it back unchanged", async () => {
    const admin = await member(owner, w, "a", "admin");
    const { geocoder } = stubGeocoder(FOUND);
    const made = await jobApi(admin.who, geocoder).create({
      id: uuidv7(),
      customerId: w.a.customerId,
      name: "Kept",
      address: "1 Main St",
    });
    if (made.result !== "created") throw new Error("unreachable");
    const before = await stored(made.job.id);
    const { geocoder: silent, asked } = stubGeocoder(null);
    const updated = await jobApi(admin.who, silent).update({
      jobId: made.job.id,
      customerId: w.a.customerId,
      name: "Kept, renamed",
      address: "1 Main St",
      location: { lat: FOUND.lat, lng: FOUND.lng, radiusM: 300 },
    });
    expect(asked).toEqual([]);
    expect(updated).toMatchObject({
      result: "updated",
      lookup: null,
      job: { locationSource: "google", location: { radiusM: 300 } },
    });
    expect(await stored(made.job.id)).toEqual({ ...before, radiusM: 300 });
    // Another pair is the office's own correction.
    await jobApi(admin.who, silent).update({
      jobId: made.job.id,
      customerId: w.a.customerId,
      name: "Kept, renamed",
      address: "1 Main St",
      location: { lat: 41.9, lng: -71.4, radiusM: 300 },
    });
    expect(await stored(made.job.id)).toMatchObject({ source: "pasted", placeId: null });
  });

  it("keeps the stored place when an update names none, whatever set it since", async () => {
    const admin = await member(owner, w, "a", "admin");
    const facts = { customerId: w.a.customerId, name: "Elmgrove", address: "1 Main St" };
    const made = await jobApi(admin.who, noGeocoder).create({ id: uuidv7(), ...facts });
    if (made.result !== "created") throw new Error("unreachable");
    // The admin's phone marks the place while the office's panel is open.
    const pin = { lat: 41.83, lng: -71.39, radiusM: 150 };
    const { geocoder, asked } = stubGeocoder(FOUND);
    await jobApi(admin.who, geocoder).setLocation({ jobId: made.job.id, location: pin });
    const before = await stored(made.job.id);
    const saved = await jobApi(admin.who, geocoder).update({
      jobId: made.job.id,
      ...facts,
      notes: "Side door",
    });
    expect(saved).toMatchObject({
      result: "updated",
      lookup: null,
      job: { notes: "Side door", location: pin },
    });
    expect(asked).toEqual([]);
    expect(await stored(made.job.id)).toEqual(before);
  });

  it("looks a changed address up on update", async () => {
    const admin = await member(owner, w, "a", "admin");
    const { geocoder, asked } = stubGeocoder(FOUND);
    const made = await jobApi(admin.who, noGeocoder).create({
      id: uuidv7(),
      customerId: w.a.customerId,
      name: "Moved",
    });
    if (made.result !== "created") throw new Error("unreachable");
    const updated = await jobApi(admin.who, geocoder).update({
      jobId: made.job.id,
      customerId: w.a.customerId,
      name: "Moved",
      address: "1 Main St",
      location: null,
    });
    expect(asked).toEqual(["1 Main St"]);
    expect(updated).toMatchObject({
      lookup: { outcome: "found" },
      job: { locationSource: "google" },
    });
  });

  it("records a location set from the phone as the phone's", async () => {
    const admin = await member(owner, w, "a", "admin");
    const made = await jobApi(admin.who, noGeocoder).create({
      id: uuidv7(),
      customerId: w.a.customerId,
      name: "Standing here",
    });
    if (made.result !== "created") throw new Error("unreachable");
    await jobApi(admin.who, noGeocoder).setLocation({
      jobId: made.job.id,
      location: { lat: 41.8, lng: -71.4, radiusM: JOBSITE_RADIUS_M },
    });
    expect(await stored(made.job.id)).toMatchObject({ source: "phone", placeId: null });
  });
});

describe("the radius", () => {
  it("starts at 250 m", () => {
    expect(JOBSITE_RADIUS_M).toBe(250);
  });

  it("is refused under 100 m by the office's writers, and taken at 100", async () => {
    const admin = await member(owner, w, "a", "admin");
    const api = jobApi(admin.who, noGeocoder);
    const id = uuidv7();
    const facts = { customerId: w.a.customerId, name: "Tight" };
    for (const radiusM of [1, 99]) {
      expect(
        await outcome(
          api.create({ id, ...facts, location: { lat: 41.8, lng: -71.4, radiusM } }),
        ),
      ).toBe("BAD_REQUEST");
      expect(await outcome(api.create({ id, ...facts, address: "x", radiusM }))).toBe(
        "BAD_REQUEST",
      );
    }
    const made = await api.create({
      id,
      ...facts,
      location: { lat: 41.8, lng: -71.4, radiusM: 100 },
    });
    expect(made.result).toBe("created");
    expect(
      await outcome(
        api.update({
          jobId: id,
          ...facts,
          location: { lat: 41.8, lng: -71.4, radiusM: 99 },
        }),
      ),
    ).toBe("BAD_REQUEST");
  });

  it("is not narrowed on the phone's job.setLocation", async () => {
    const admin = await member(owner, w, "a", "admin");
    const api = jobApi(admin.who, noGeocoder);
    const made = await api.create({
      id: uuidv7(),
      customerId: w.a.customerId,
      name: "Old",
    });
    if (made.result !== "created") throw new Error("unreachable");
    expect(
      (
        await api.setLocation({
          jobId: made.job.id,
          location: { lat: 41.8, lng: -71.4, radiusM: 50 },
        })
      ).result,
    ).toBe("updated");
  });
});
