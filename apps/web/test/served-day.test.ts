// The calendar day a page is served on: the company's, in the company's zone, whatever zone
// the server's process runs in. The zone is passed in, never read from this process, so the
// suite says the same under TZ=UTC as on a machine in New York.
import { describe, expect, it } from "vitest";

import { rangeOf } from "../src/app/(office)/hours/hours-view";
import { scheduleOf, SCHEDULE_FILTERS } from "../src/app/(office)/schedule/schedule-view";
import { servedDay } from "../src/app/url-filters";

// 20:30 in New York (UTC-5 in December) is 01:30 UTC the next day.
const SATURDAY_EVENING = Date.UTC(2026, 11, 13, 1, 30); // Saturday 2026-12-12, 20:30 EST
const SUNDAY_EVENING = Date.UTC(2026, 11, 14, 1, 30); // Sunday 2026-12-13, 20:30 EST

describe("servedDay", () => {
  it("is the company's day on a Saturday evening in New York, not UTC's Sunday", () => {
    expect(servedDay(SATURDAY_EVENING, "America/New_York")).toBe("2026-12-12");
  });

  it("is the company's Sunday on a Sunday evening, so the week is the one ending today", () => {
    const day = servedDay(SUNDAY_EVENING, "America/New_York");
    expect(day).toBe("2026-12-13");
    // Schedule and Hours open on the week Monday 7 to Sunday 13, not on next week.
    expect(scheduleOf(SCHEDULE_FILTERS, day!).weekStart).toBe("2026-12-07");
    expect(
      rangeOf({ range: "this", from: "", to: "", flagged: "", person: "" }, day!),
    ).toEqual({
      from: "2026-12-07",
      to: "2026-12-13",
    });
  });

  it("is UTC's day for a company in UTC, and another zone's for a company there", () => {
    expect(servedDay(SUNDAY_EVENING, "UTC")).toBe("2026-12-14");
    expect(servedDay(SUNDAY_EVENING, "America/Los_Angeles")).toBe("2026-12-13");
  });

  it("is no day when the company's zone is not known", () => {
    expect(servedDay(SUNDAY_EVENING, null)).toBeNull();
  });
});
