// Google's Geocoding on this server (server/places.ts): no key asks nothing; with one,
// Google is asked with it, and a question it does not answer is one line of the log. No
// network: `fetch` is a stand-in.
import { afterEach, describe, expect, it, vi } from "vitest";

import { geocoderFor } from "../src/server/places";

const never = (() => {
  throw new Error("Google was asked");
}) as unknown as typeof fetch;

// Google answering this status to every question, and the questions it was asked.
function answering(status: string) {
  const asked: URL[] = [];
  const send = ((url: URL) => {
    asked.push(new URL(String(url)));
    return Promise.resolve(new Response(JSON.stringify({ status, results: [] })));
  }) as unknown as typeof fetch;
  return { asked, geocoder: geocoderFor({ GOOGLE_MAPS_KEY: "k-test" }, send) };
}

describe("geocoderFor", () => {
  afterEach(() => vi.restoreAllMocks());

  it("asks nothing without a key", async () => {
    for (const env of [{}, { GOOGLE_MAPS_KEY: "" }, { GOOGLE_MAPS_KEY: "  " }]) {
      const geocoder = geocoderFor(env, never);
      expect(geocoder.configured).toBe(false);
      expect(await geocoder.byAddress("1 Main St")).toBeNull();
    }
  });

  it("asks Google with the key it is given", async () => {
    const { asked, geocoder } = answering("ZERO_RESULTS");
    expect(geocoder.configured).toBe(true);
    expect(await geocoder.byAddress("1 Main St")).toBeNull();
    expect(asked[0]!.searchParams.get("key")).toBe("k-test");
  });

  it("logs why Google did not answer, in one line of its word and nothing else", async () => {
    const lines = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await answering("ZERO_RESULTS").geocoder.byAddress("1 Main St");
    expect(lines).not.toHaveBeenCalled();
    await answering("REQUEST_DENIED").geocoder.byAddress("1 Main St");
    expect(lines.mock.calls).toEqual([['{"trader_lookup":{"status":"REQUEST_DENIED"}}']]);
  });
});
