// A jobsite's place from Google's Geocoding API, asked by the server only: the office's
// browser loads nothing of Google's. One request per question, never inside a transaction
// (write.ts, refresh.ts), given up after 3 s. Any failure, a missing key included, is "not
// found": the job saves as it would have without a lookup, and the office pastes a link or
// sets the place from the phone.
//
// What is relied on, from Google's pages (read 2026-12-14):
// - A lookup by address is `GET https://maps.googleapis.com/maps/api/geocode/json` with
//   `address` and `key` (developers.google.com/maps/documentation/geocoding/requests-geocoding).
//   A lookup by a place's id is the same URL with `place_id` and `key`
//   (developers.google.com/maps/documentation/geocoding/requests-places-geocoding); its
//   answer has the same shape.
// - The answer: `status`, and `results[]` each with `formatted_address`, `place_id`,
//   `geometry.location` {lat, lng}, `geometry.location_type` and, when Google matched only
//   part of the address, `partial_match: true` (requests-geocoding, "Geocoding responses").
// - `status` is `OK` when at least one result came back and `ZERO_RESULTS` when none did;
//   `OVER_DAILY_LIMIT`, `OVER_QUERY_LIMIT`, `REQUEST_DENIED`, `INVALID_REQUEST` and
//   `UNKNOWN_ERROR` are failures (requests-geocoding, "Status codes"). All but `OK` are
//   "not found" here; `error_message` is never read or kept.
// - `location_type` `ROOFTOP` is a precise geocode, down to the street address; the other
//   three (`RANGE_INTERPOLATED`, `GEOMETRIC_CENTER`, `APPROXIMATE`) are approximations
//   (requests-geocoding). Exact here is ROOFTOP with no partial match.
// - Coordinates may be cached "for up to 30 consecutive calendar days, after which you must
//   delete" them; a place's id may be stored indefinitely
//   (developers.google.com/maps/documentation/geocoding/policies, "Exceptions from caching
//   restrictions"). contract/places.ts holds both, and refresh.ts keeps to them.
import { z } from "zod";

export const GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json";
export const LOOKUP_TIMEOUT_MS = 3_000;

// What a lookup found: the address as Google wrote it, the place's id, where it is, and
// whether the match is exact (a rooftop, with every part of the address matched).
export type Found = {
  placeId: string;
  address: string;
  lat: number;
  lng: number;
  exact: boolean;
};

export type Geocoder = {
  // Whether a question can be asked at all: false with no key, and then nothing is asked.
  configured: boolean;
  byAddress(address: string): Promise<Found | null>;
  byPlaceId(placeId: string): Promise<Found | null>;
};

// The host that names no key: nothing is ever found.
export const noGeocoder: Geocoder = {
  configured: false,
  byAddress: () => Promise.resolve(null),
  byPlaceId: () => Promise.resolve(null),
};

const answer = z.object({
  status: z.string(),
  results: z
    .array(
      z.object({
        formatted_address: z.string(),
        place_id: z.string().min(1),
        partial_match: z.boolean().optional(),
        geometry: z.object({
          location: z.object({
            lat: z.number().min(-90).max(90),
            lng: z.number().min(-180).max(180),
          }),
          location_type: z.string(),
        }),
      }),
    )
    .default([]),
});

export function createGoogleGeocoder(deps: {
  key: string;
  fetch: typeof fetch;
  timeoutMs?: number;
}): Geocoder {
  const ask = async (param: "address" | "place_id", value: string) => {
    const url = new URL(GEOCODE_URL);
    url.searchParams.set(param, value);
    url.searchParams.set("key", deps.key);
    try {
      const response = await deps.fetch(url, {
        signal: AbortSignal.timeout(deps.timeoutMs ?? LOOKUP_TIMEOUT_MS),
      });
      if (!response.ok) return null;
      const parsed = answer.safeParse(await response.json());
      if (!parsed.success || parsed.data.status !== "OK") return null;
      // The first result is Google's best.
      const best = parsed.data.results[0];
      if (best === undefined) return null;
      return {
        placeId: best.place_id,
        address: best.formatted_address,
        lat: best.geometry.location.lat,
        lng: best.geometry.location.lng,
        exact: best.geometry.location_type === "ROOFTOP" && best.partial_match !== true,
      };
    } catch {
      // The network, the timeout, an answer that is not JSON: not found. Nothing of the
      // request is reported, since its address carries the key.
      return null;
    }
  };
  return {
    configured: true,
    byAddress: (address) => ask("address", address),
    byPlaceId: (placeId) => ask("place_id", placeId),
  };
}
