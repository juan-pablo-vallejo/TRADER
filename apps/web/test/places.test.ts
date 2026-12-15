// Google's Geocoding on this server (server/places.ts): no key asks nothing; with one,
// Google is asked with it. No network: `fetch` is a stand-in.
import { describe, expect, it } from "vitest";

import { geocoderFor } from "../src/server/places";

const never = (() => {
  throw new Error("Google was asked");
}) as unknown as typeof fetch;

describe("geocoderFor", () => {
  it("asks nothing without a key", async () => {
    for (const env of [{}, { GOOGLE_MAPS_KEY: "" }, { GOOGLE_MAPS_KEY: "  " }]) {
      const geocoder = geocoderFor(env, never);
      expect(geocoder.configured).toBe(false);
      expect(await geocoder.byAddress("1 Main St")).toBeNull();
    }
  });

  it("asks Google with the key it is given", async () => {
    const asked: URL[] = [];
    const send = ((url: URL) => {
      asked.push(new URL(String(url)));
      return Promise.resolve(
        new Response(JSON.stringify({ status: "ZERO_RESULTS", results: [] })),
      );
    }) as unknown as typeof fetch;
    const geocoder = geocoderFor({ GOOGLE_MAPS_KEY: "k-test" }, send);
    expect(geocoder.configured).toBe(true);
    expect(await geocoder.byAddress("1 Main St")).toBeNull();
    expect(asked[0]!.searchParams.get("key")).toBe("k-test");
  });
});
