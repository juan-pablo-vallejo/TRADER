// Google's Geocoding as this server hands it to job.create, job.update and the refresh of
// places (packages/api, jobs/places.ts). `GOOGLE_MAPS_KEY` (.env.example) is read per call,
// on the server only: it is never NEXT_PUBLIC_, and the office's browser loads nothing of
// Google's. Blank, nothing is asked and every address is "not found". A question that failed
// is one line of the log, `trader_lookup`: the one word for why and nothing else.
import { createGoogleGeocoder, noGeocoder, type Geocoder } from "@trader/api";

type Env = Record<string, string | undefined>;

export function geocoderFor(env: Env, send: typeof fetch): Geocoder {
  const key = env.GOOGLE_MAPS_KEY?.trim() ?? "";
  if (key === "") return noGeocoder;
  return createGoogleGeocoder({
    key,
    fetch: send,
    log: (status) => console.log(JSON.stringify({ trader_lookup: { status } })),
  });
}

// The deployment's own, the key read when a question is asked.
export const webGeocoder: Geocoder = {
  get configured() {
    return geocoderFor(process.env, fetch).configured;
  },
  byAddress: (address) => geocoderFor(process.env, fetch).byAddress(address),
  byPlaceId: (placeId) => geocoderFor(process.env, fetch).byPlaceId(placeId),
};
