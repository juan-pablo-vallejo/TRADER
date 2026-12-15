// Google's documented link to a point on its map: `api=1` and the pair as `query`, its
// comma encoded as %2C (developers.google.com/maps/documentation/urls/get-started,
// "Search", read 2026-12-14). A link the person opens; the office loads nothing of Google's.
export const pinUrl = (lat: number, lng: number): string =>
  `https://www.google.com/maps/search/?api=1&query=${lat}%2C${lng}`;

// Google lets coordinates be cached "for up to 30 consecutive calendar days, after which
// you must delete" them; a place's id may be stored indefinitely
// (developers.google.com/maps/documentation/geocoding/policies, "Exceptions from caching
// restrictions", read 2026-12-14). A `google` location read more than KEEP_DAYS ago is
// never served or used, whether or not its row has been cleared yet (jobs/refresh.ts
// clears it); one read REFRESH_AFTER_DAYS ago or more is read again, five days early so a
// day or two of failures still leaves time. Pasted and phone locations are the office's
// own and never age.
export const KEEP_DAYS = 30;
export const REFRESH_AFTER_DAYS = 25;

const DAY_MS = 24 * 60 * 60_000;

export const daysBefore = (now: Date, days: number): Date =>
  new Date(now.getTime() - days * DAY_MS);

// A job's place as its row stores it.
export type StoredPlace = {
  lat: number | null;
  lng: number | null;
  radiusM: number | null;
  locationSource: "google" | "pasted" | "phone" | null;
  locatedAt: Date | null;
};

// The place as it may be served and used at `now`: all three of its numbers or none
// (jobs.ts), and none for a `google` one read before KEEP_DAYS ago.
export function servedPlace(
  row: StoredPlace,
  now: Date,
): { lat: number; lng: number; radiusM: number } | null {
  const { lat, lng, radiusM } = row;
  if (lat === null || lng === null || radiusM === null) return null;
  if (
    row.locationSource === "google" &&
    (row.locatedAt === null || row.locatedAt < daysBefore(now, KEEP_DAYS))
  ) {
    return null;
  }
  return { lat, lng, radiusM };
}
