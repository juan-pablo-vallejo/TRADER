// A screen's filters in its address (url-filters.ts): a change is made on the address as it
// stands, so of two quick changes neither is lost.
import { describe, expect, it } from "vitest";

import { readFilters, writeFilters } from "../src/app/url-filters";

const FILTERS = { view: "person", who: "", week: "" };

describe("a change of filter", () => {
  it("keeps the change made just before it", () => {
    const first = writeFilters(FILTERS, { view: "job" }, "");
    const second = writeFilters(FILTERS, { who: "ana" }, first);
    expect(readFilters(FILTERS, new URLSearchParams(second))).toEqual({
      view: "job",
      who: "ana",
      week: "",
    });
  });

  it("keeps what the address holds that is not this screen's", () => {
    expect(writeFilters(FILTERS, { who: "ana" }, "?do=shift")).toBe("?do=shift&who=ana");
  });

  it("leaves a filter at its default out, and the plain address plain", () => {
    expect(writeFilters(FILTERS, { who: "" }, "?who=ana&view=job")).toBe("?view=job");
    expect(writeFilters(FILTERS, { view: "person" }, "?view=job")).toBe("");
  });
});
