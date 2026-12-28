// The office's Today: which rows need attention and in what order, and who stands under
// which heading. A status is the shared function's; this holds the layout.
import { describe, expect, it } from "vitest";

import {
  attention,
  attentionShown,
  ATTENTION_ROWS,
  bands,
  cardCounts,
  correctHref,
  minuteOf,
  todayFigures,
  nextShift,
  type Person,
  type Today,
} from "../src/app/(office)/today/today-view";

const id = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const J = id(901);
const K = id(902);
const off = { status: "off" } as const;
const person = (
  n: number,
  name: string,
  shifts: [string, string, boolean][],
  clock: Person["clock"] = off,
): Person => ({
  person: {
    id: id(n),
    name,
    phone: n % 2 === 0 ? null : `+1401555${String(n).padStart(4, "0")}`,
  },
  shifts: shifts.map(([jobId, start, clockedIn], i) => ({
    id: id(n * 10 + i),
    jobId,
    start,
    end: "15:30",
    clockedIn,
  })),
  clock,
  workedMs: 0,
  workedJobIds: [],
});
const on = (
  jobId: string,
  status: "working" | "paused" = "working",
): Person["clock"] => ({
  status,
  jobId,
  since: new Date("2026-11-16T12:00:00Z"),
  sinceDay: "2026-11-16",
});
const today = (people: Person[], earlier: Today["earlier"] = []): Today => ({
  timezone: "America/New_York",
  today: "2026-11-16",
  asOf: new Date("2026-11-16T14:00:00Z"),
  people,
  earlier,
  jobs: [],
  money: { owed: [], overdue: [], drafts: 0, completeJobsNotInvoiced: 0 },
  unlocated: [],
});
const left = (n: number, name: string, sinceDay: string): Today["earlier"][number] => ({
  person: { id: id(n), name, phone: null },
  jobId: K,
  since: new Date(`${sinceDay}T21:00:00Z`),
  sinceDay,
  state: "working",
});

describe("what needs attention", () => {
  it("is open sessions first, oldest first, then the late by how long ago", () => {
    const rows = attention(
      today(
        [
          person(1, "Late since nine", [[J, "09:00", false]]),
          person(2, "Late since seven", [[J, "07:00", false]]),
          person(3, "Working", [[J, "07:00", true]], on(J)),
          person(4, "Expected", [[J, "13:00", false]]),
          person(5, "Done", [[J, "07:00", true]]),
        ],
        [left(6, "Forgot Friday", "2026-11-13"), left(7, "Forgot Sunday", "2026-11-15")],
      ),
      "10:00",
    );
    expect(rows.map((r) => [r.kind, r.person.name])).toEqual([
      ["open", "Forgot Friday"],
      ["open", "Forgot Sunday"],
      ["late", "Late since seven"],
      ["late", "Late since nine"],
    ]);
    // The late row names the shift they are late for.
    expect(rows[2]).toMatchObject({ jobId: J, start: "07:00" });
  });

  it("admits nobody without an action: on the clock, expected and done are not here", () => {
    expect(
      attention(
        today([
          person(1, "Working", [[J, "07:00", false]], on(J)),
          person(2, "Expected", [[J, "10:10", false]]),
          person(3, "Done", [[J, "07:00", true]]),
        ]),
        "10:00",
      ),
    ).toEqual([]);
  });

  it("becomes late on the minute, with no new answer from the server", () => {
    const day = today([person(1, "Ana", [[J, "07:00", false]])]);
    expect(attention(day, "07:14")).toEqual([]);
    expect(attention(day, "07:15").map((r) => r.kind)).toEqual(["late"]);
  });

  it("sends Correct to the week of the day the session was left open, that day and its form", () => {
    const href = (day: string) => {
      const [row] = attention(today([], [left(6, "Forgot", day)]), "10:00");
      if (row?.kind !== "open") throw new Error("an open session is the row");
      return correctHref(row);
    };
    expect(href("2026-11-13")).toBe(
      `/hours?range=dates&from=2026-11-09&to=2026-11-15&who=${id(6)}&day=2026-11-13&open=1`,
    );
    // A Sunday is its week's last day.
    expect(href("2026-11-15")).toBe(
      `/hours?range=dates&from=2026-11-09&to=2026-11-15&who=${id(6)}&day=2026-11-15&open=1`,
    );
  });

  it("shows ten rows at most", () => {
    expect(ATTENTION_ROWS).toBe(10);
    const many = Array.from({ length: 14 }, (_, n) =>
      person(n + 1, `Late ${n}`, [[J, "07:00", false]]),
    );
    expect(attention(today(many), "10:00")).toHaveLength(14);
  });
});

describe("who stands under which heading", () => {
  it("puts working and on a break together, then expected, then done; the late in none", () => {
    const sorted = bands(
      today([
        person(1, "Working", [[J, "07:00", true]], on(J)),
        person(2, "On a break", [[J, "07:00", true]], on(J, "paused")),
        person(3, "Expected", [[K, "13:00", false]]),
        person(4, "Late", [[J, "07:00", false]]),
        person(5, "Done", [[J, "07:00", true]]),
      ]),
      "10:00",
    );
    expect(sorted.working.map((p) => [p.person.name, p.paused])).toEqual([
      ["On a break", true],
      ["Working", false],
    ]);
    expect(sorted.expected.map((p) => p.person.name)).toEqual(["Expected"]);
    expect(sorted.done.map((p) => p.person.name)).toEqual(["Done"]);
  });

  it("has a clock left open on an earlier day among those on the clock, once, with its day", () => {
    const ana = left(1, "Ana", "2026-11-13");
    const day = today(
      [
        // On today's schedule too, and still on Friday's clock.
        person(1, "Ana", [[J, "07:00", false]], {
          status: "working",
          jobId: ana.jobId,
          since: ana.since,
          sinceDay: ana.sinceDay,
        }),
        person(3, "Cleo", [[J, "07:00", true]], on(J)),
      ],
      [ana, left(2, "Ben", "2026-11-14")],
    );
    expect(bands(day, "10:00").working.map((p) => [p.person.name, p.sinceDay])).toEqual([
      ["Ana", "2026-11-13"],
      ["Ben", "2026-11-14"],
      ["Cleo", "2026-11-16"],
    ]);
    // The figure over the list counts the same people, never none beside one it names.
    expect(todayFigures(day, "10:00").working).toBe(3);
    expect(cardCounts(day, "10:00").people).toBe(3);
  });

  it("names the shift an expected person is expected on: the earliest still waiting", () => {
    expect(
      nextShift(
        person(1, "Ana", [
          [J, "13:00", false],
          [K, "07:00", true],
          [K, "11:00", false],
        ]),
      ),
    ).toMatchObject({ jobId: K, start: "11:00" });
    expect(nextShift(person(1, "Ana", [[J, "07:00", true]]))).toBeNull();
  });
});

describe("the minute the page is read by", () => {
  const day = today([person(1, "Ana", [[J, "07:00", false]])]);

  it("is the clock's while the day is the answer's", () => {
    expect(minuteOf(day, Date.parse("2026-11-16T12:15:00Z"))).toBe("07:15");
  });

  it("is the answer's own past midnight, until the next answer brings the new day", () => {
    expect(minuteOf(day, Date.parse("2026-11-17T05:00:10Z"))).toBe("09:00");
  });
});

describe("jobsites with no location", () => {
  const unlocated = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: id(200 + i), name: `Site ${i}` }));

  it("follow the rows that need a person, and share their ten", () => {
    const late = Array.from({ length: 8 }, (_, n) =>
      person(n + 1, `Late ${n}`, [[J, "07:00", false]]),
    );
    const day = { ...today(late), unlocated: unlocated(4) };
    const shown = attentionShown(day, "10:00");
    expect(shown.rows).toHaveLength(8);
    expect(shown.places.map((p) => p.name)).toEqual(["Site 0", "Site 1"]);
    expect(shown.more).toBe(2);
    expect(shown.moreHref).toBe("/jobs");
  });

  it("stand by the numbers in their names, whichever ten are shown", () => {
    const units = [1, 10, 11, 12, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({
      id: id(300 + n),
      name: `Unit ${n}`,
    }));
    const shown = attentionShown({ ...today([]), unlocated: units }, "10:00");
    expect(shown.places.map((p) => p.name)).toEqual(
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `Unit ${n}`),
    );
  });

  it("are all there is when nobody needs anything, and lead to Jobs past ten", () => {
    const shown = attentionShown({ ...today([]), unlocated: unlocated(12) }, "10:00");
    expect(shown.rows).toEqual([]);
    expect(shown.places).toHaveLength(10);
    expect(shown.more).toBe(2);
    expect(shown.moreHref).toBe("/jobs");
  });
});

describe("the title row's figures and the cards' counts", () => {
  const day = (): Today => ({
    ...today(
      [
        person(1, "Late", [[J, "07:00", false]]),
        person(2, "Working", [[J, "07:00", true]], on(J)),
        person(3, "On a break", [[J, "07:00", true]], on(J, "paused")),
        person(4, "Expected", [[J, "13:00", false]]),
        person(5, "Done", [[J, "07:00", true]]),
      ],
      [left(6, "Forgot", "2026-11-13")],
    ),
    unlocated: [{ id: K, name: "Nowhere" }],
    money: {
      owed: [{ currency: "USD", cents: 50_000, invoices: 2 }],
      overdue: [],
      drafts: 1,
      completeJobsNotInvoiced: 2,
    },
  });

  it("are on the clock now, expected, late and owed, as the cards below count them", () => {
    expect(todayFigures(day(), "10:00")).toEqual({
      working: 3,
      expected: 1,
      late: 1,
      owed: [{ currency: "USD", cents: 50_000 }],
    });
  });

  it("count everything needing attention, hidden past ten included, and everyone of today", () => {
    expect(cardCounts(day(), "10:00")).toEqual({ attention: 3, people: 5 });
  });

  it("owe nothing as no amount, not as a currency the company may not use", () => {
    expect(todayFigures(today([]), "10:00").owed).toEqual([]);
  });

  it("turn a person late on the minute", () => {
    const one = today([person(1, "Ana", [[J, "07:00", false]])]);
    expect(todayFigures(one, "07:14")).toMatchObject({ expected: 1, late: 0 });
    expect(todayFigures(one, "07:15")).toMatchObject({ expected: 0, late: 1 });
  });
});
