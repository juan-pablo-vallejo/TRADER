// A jobsite's place from Google's Geocoding API, asked by the server only: the office's
// browser loads nothing of Google's. One request per question, never inside a transaction
// (write.ts, refresh.ts), given up after 3 s. An address Google does not know is "not
// found". A question it refused, or that nothing came back to, is "no answer", which says
// nothing of the address. Either way the job saves as it would have without a lookup, and
// the server's log keeps one word of a question that failed. With no key nothing is asked
// and nothing is found.
//
// What is relied on, from Google's pages (read 2026-12-14, and "Status codes" again
// 2026-12-23):
// - A lookup by address is `GET https://maps.googleapis.com/maps/api/geocode/json` with
//   `address` and `key` (developers.google.com/maps/documentation/geocoding/requests-geocoding).
//   A lookup by a place's id is the same URL with `place_id` and `key`
//   (developers.google.com/maps/documentation/geocoding/requests-places-geocoding); its
//   answer has the same shape.
// - The answer: `status`, and `results[]` each with `formatted_address`, `place_id`,
//   `geometry.location` {lat, lng}, `geometry.location_type` and, when Google matched only
//   part of the address, `partial_match: true` (requests-geocoding, "Geocoding responses").
//   One result as a rule, and several "when address queries are ambiguous" (the same page).
// - `status` is `OK` when at least one result came back and `ZERO_RESULTS` when none did;
//   `OVER_DAILY_LIMIT`, `OVER_QUERY_LIMIT`, `REQUEST_DENIED`, `INVALID_REQUEST` and
//   `UNKNOWN_ERROR` are failures (requests-geocoding, "Status codes"). `error_message` is
//   never read or kept.
// - `INVALID_REQUEST` "generally indicates that the query" is missing (the same section):
//   Google read no address in what was typed, and asked again it would read none. It is
//   logged as a failure, and is "not found".
// - A place's id can go out of use: Places answers `NOT_FOUND` for one that has, and
//   `INVALID_REQUEST` for one it cannot read
//   (developers.google.com/maps/documentation/places/web-service/place-id, read 2026-12-23).
//   Geocoding's own page does not say which it answers. Both are "not found" here, and the
//   refresh goes on to ask by the address.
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

// What a lookup found: the address as Google wrote it, the place's id, where it is, whether
// the match is exact (a rooftop, with every part of the address matched), and whether Google
// had other places for the same address.
export type Found = {
  placeId: string;
  address: string;
  lat: number;
  lng: number;
  exact: boolean;
  ambiguous: boolean;
};

// What a question comes to: a place, null for none there, or no answer.
export type Answer = Found | null | "no_answer";

export const isFound = (answer: Answer): answer is Found =>
  answer !== null && answer !== "no_answer";

// Google's words for a question that failed.
const failure = z.enum([
  "OVER_DAILY_LIMIT",
  "OVER_QUERY_LIMIT",
  "REQUEST_DENIED",
  "INVALID_REQUEST",
  "UNKNOWN_ERROR",
]);

// Why a question failed: Google's word, "http" for an error page or an answer that cannot
// be read, "network" when none came in time. All that is ever logged of a question, whose
// own text holds the address and the key.
export type Failure = z.infer<typeof failure> | "http" | "network";

export type Geocoder = {
  // Whether a question can be asked at all: false with no key, and then nothing is asked.
  configured: boolean;
  byAddress(address: string): Promise<Answer>;
  byPlaceId(placeId: string): Promise<Answer>;
};

// The host that names no key: nothing is ever found.
export const noGeocoder: Geocoder = {
  configured: false,
  byAddress: () => Promise.resolve(null),
  byPlaceId: () => Promise.resolve(null),
};

const reply = z.object({
  status: z.enum(["OK", "ZERO_RESULTS", "NOT_FOUND", ...failure.options]),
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
  // Told of each question that failed.
  log: (why: Failure) => void;
}): Geocoder {
  const ask = async (param: "address" | "place_id", value: string): Promise<Answer> => {
    const url = new URL(GEOCODE_URL);
    url.searchParams.set(param, value);
    url.searchParams.set("key", deps.key);
    const failed = (why: Failure): Answer => {
      deps.log(why);
      return why === "INVALID_REQUEST" ? null : "no_answer";
    };
    let body: unknown;
    try {
      const response = await deps.fetch(url, {
        signal: AbortSignal.timeout(deps.timeoutMs ?? LOOKUP_TIMEOUT_MS),
      });
      if (!response.ok) return failed("http");
      body = await response.json();
    } catch (error) {
      // What came is not JSON; or nothing did, in time or whole.
      return failed(error instanceof SyntaxError ? "http" : "network");
    }
    const read = reply.safeParse(body);
    if (!read.success) return failed("http");
    const { status, results } = read.data;
    if (status !== "OK" && status !== "ZERO_RESULTS" && status !== "NOT_FOUND") {
      return failed(status);
    }
    // The first result is Google's best.
    const best = results[0];
    if (best === undefined) return null;
    return {
      placeId: best.place_id,
      address: best.formatted_address,
      lat: best.geometry.location.lat,
      lng: best.geometry.location.lng,
      exact: best.geometry.location_type === "ROOFTOP" && best.partial_match !== true,
      ambiguous: results.length > 1,
    };
  };
  return {
    configured: true,
    byAddress: (address) => ask("address", address),
    byPlaceId: (placeId) => ask("place_id", placeId),
  };
}
