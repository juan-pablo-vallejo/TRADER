// A job's place as it may be served at a moment: all three numbers or none, and none for a
// `google` one read more than 30 days before, or with no time read at all.
import { describe, expect, it } from "vitest";

import { servedPlace, type StoredPlace } from "../../src/contract/places";

const NOW = new Date("2026-12-14T15:00:00.000Z");
const DAY = 24 * 60 * 60_000;
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);

const place = (o: Partial<StoredPlace>): StoredPlace => ({
  lat: 41.8,
  lng: -71.4,
  radiusM: 250,
  locationSource: "google",
  locatedAt: daysAgo(1),
  ...o,
});

describe("servedPlace", () => {
  it("serves a google place read within 30 days, and none past them", () => {
    expect(servedPlace(place({ locatedAt: daysAgo(30) }), NOW)).toEqual({
      lat: 41.8,
      lng: -71.4,
      radiusM: 250,
    });
    expect(servedPlace(place({ locatedAt: daysAgo(30.01) }), NOW)).toBeNull();
  });

  it("serves a google place with no time read as no place", () => {
    expect(servedPlace(place({ locatedAt: null }), NOW)).toBeNull();
  });

  it("serves a pasted or phone place of any age, or with no time read", () => {
    for (const locationSource of ["pasted", "phone"] as const) {
      expect(
        servedPlace(place({ locationSource, locatedAt: daysAgo(400) }), NOW),
      ).not.toBeNull();
      expect(servedPlace(place({ locationSource, locatedAt: null }), NOW)).not.toBeNull();
    }
  });
});
