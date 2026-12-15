// A job's location as one field (jobs/location.ts): a pasted pair and a maps address read
// into the same place, a short link refused by name, and nonsense refused.
import { JOBSITE_RADIUS_M, MAX_JOBSITE_RADIUS_M } from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import {
  locationText,
  parseLocation,
  lookUpAgain,
  parseRadius,
} from "../src/app/(office)/jobs/location";

const PLACE = { ok: true, lat: 41.824, lng: -71.4128 };

describe("a job's location, pasted", () => {
  it("reads a pair of coordinates as a map shows it", () => {
    for (const text of [
      "41.8240, -71.4128",
      "41.8240,-71.4128",
      "  41.824   -71.4128 ",
      "(41.8240, -71.4128)",
      "41.8240; -71.4128",
    ]) {
      expect([text, parseLocation(text)]).toEqual([text, PLACE]);
    }
  });

  it("reads a maps address that carries the pair into the same location", () => {
    for (const address of [
      // Google: the place's own pair, more exact than the view's center beside it.
      "https://www.google.com/maps/place/14+Elmgrove+Ave,+Providence,+RI/@41.8251,-71.4101,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d41.8240!4d-71.4128",
      "https://www.google.com/maps/@41.8240,-71.4128,17z",
      "https://www.google.com/maps?q=41.8240,-71.4128",
      "https://maps.google.com/?ll=41.8240,-71.4128&z=17",
      "https://www.google.com/maps/search/?api=1&query=41.8240%2C-71.4128",
      "https://www.google.com/maps?q=loc:41.8240,-71.4128",
      // Apple.
      "https://maps.apple.com/?ll=41.8240,-71.4128&q=Dropped%20Pin",
      "https://maps.apple.com/place?coordinate=41.8240,-71.4128",
      // Without its scheme, as an address bar copies it.
      "www.google.com/maps/@41.8240,-71.4128,17z",
    ]) {
      expect([address, parseLocation(address)]).toEqual([address, PLACE]);
    }
    // The pair and the address are one location.
    expect(parseLocation("https://www.google.com/maps?q=41.8240,-71.4128")).toEqual(
      parseLocation("41.8240, -71.4128"),
    );
  });

  it("refuses a short link by name: it hides the coordinates", () => {
    for (const short of [
      "https://maps.app.goo.gl/AbCdEf123456",
      "https://goo.gl/maps/AbCdEf",
      "maps.app.goo.gl/AbCdEf123456",
      "https://g.co/kgs/abc",
    ]) {
      expect([short, parseLocation(short)]).toEqual([
        short,
        { ok: false, problem: "short_link" },
      ]);
    }
  });

  it("refuses what is no pair and no address that carries one", () => {
    expect(parseLocation("")).toEqual({ ok: false, problem: "empty" });
    expect(parseLocation("   ")).toEqual({ ok: false, problem: "empty" });
    for (const text of [
      "14 Elmgrove Ave, Providence, RI",
      "41.8240",
      "north of the river",
      "https://www.google.com/maps/place/14+Elmgrove+Ave",
      "https://example.com/",
    ]) {
      expect([text, parseLocation(text)]).toEqual([
        text,
        { ok: false, problem: "unreadable" },
      ]);
    }
    expect(parseLocation("141.8, -71.4")).toEqual({ ok: false, problem: "out_of_range" });
    expect(parseLocation("41.8, -271.4")).toEqual({ ok: false, problem: "out_of_range" });
  });

  it("shows a stored location as the pair it would be pasted as", () => {
    expect(locationText({ lat: 41.824, lng: -71.4128 })).toBe("41.824, -71.4128");
    expect(parseLocation(locationText({ lat: 41.824, lng: -71.4128 }))).toEqual(PLACE);
    expect(locationText(null)).toBe("");
  });

  it("takes a radius in whole meters, the contract's unless changed, from its floor to its ceiling", () => {
    expect(parseRadius(String(JOBSITE_RADIUS_M))).toBe(JOBSITE_RADIUS_M);
    expect(parseRadius(" 100 ")).toBe(100);
    expect(parseRadius(String(MAX_JOBSITE_RADIUS_M))).toBe(MAX_JOBSITE_RADIUS_M);
    for (const bad of [
      "",
      "0",
      "50",
      "99",
      String(MAX_JOBSITE_RADIUS_M + 1),
      "12.5",
      "-5",
      "wide",
    ]) {
      expect([bad, parseRadius(bad)]).toEqual([bad, null]);
    }
  });
});

describe("a location Google found, on an edit", () => {
  const stored = {
    address: "1 Main St",
    location: { lat: 41.824, lng: -71.4128, radiusM: 250 },
    locationSource: "google" as const,
  };
  const shown = locationText(stored.location);

  it("is looked up again when the address changes and the field still shows it", () => {
    expect(lookUpAgain(stored, { address: "2 Elm St", location: shown })).toBe(true);
  });

  it("is kept when the address is the same, or the office typed another location", () => {
    expect(lookUpAgain(stored, { address: " 1 Main St ", location: shown })).toBe(false);
    expect(lookUpAgain(stored, { address: "2 Elm St", location: "41.9, -71.4" })).toBe(
      false,
    );
  });

  it("never touches the office's own or the phone's", () => {
    for (const locationSource of ["pasted", "phone", null] as const) {
      expect(
        lookUpAgain(
          { ...stored, locationSource },
          { address: "2 Elm St", location: shown },
        ),
      ).toBe(false);
    }
  });
});
