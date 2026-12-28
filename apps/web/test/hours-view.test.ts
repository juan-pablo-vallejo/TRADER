// The Hours screen's layout of a `labor.hours` answer and the dates it asks for: a week as
// people by days, a longer range as a list, open sessions apart, and the range the address
// names. Every figure is the server's, carried as given.
import { addDays, MAX_RANGE_DAYS } from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import {
  aroundDay,
  askingDays,
  csvFile,
  dayInSchedule,
  daysIn,
  daysSentLater,
  HOURS_FILTERS,
  isWeek,
  listRows,
  missingDraft,
  missingForm,
  onlySentLater,
  opensDay,
  plannedFor,
  rangeOf,
  stepWeek,
  stillOpen,
  visitHundredths,
  wasLeft,
  weekOf,
  weekRows,
  weekTotals,
  type Cell,
  type Hours,
} from "../src/app/(office)/hours/hours-view";
import { readFilters, writeFilters } from "../src/app/use-url-filters";

const ana = { id: "00000000-0000-7000-8000-00000000000a", name: "Ana" };
const eva = { id: "00000000-0000-7000-8000-00000000000c", name: "Eva" };
const tom = { id: "00000000-0000-7000-8000-00000000000b", name: "Tom" };
const J = { id: "00000000-0000-7000-8000-0000000000f1", name: "Kitchen" };
const K = { id: "00000000-0000-7000-8000-0000000000f2", name: "Porch" };

const cell = (
  worker: Cell["worker"],
  job: Cell["job"],
  workDate: string,
  figures: Partial<Cell> = {},
): Cell => ({
  worker,
  job,
  workDate,
  hundredths: 0,
  openSessions: 0,
  flaggedEntries: 0,
  askingEntries: 0,
  flags: [],
  ...figures,
});
const day = (workDate: string, hundredths: number, o: Partial<Cell> = {}) => ({
  workDate,
  hundredths,
  openSessions: 0,
  flaggedEntries: 0,
  askingEntries: 0,
  flags: [] as Cell["flags"],
  ...o,
});

// As the server orders it: people and workers by name; cells by date, worker, job. Eva has
// no hours. Tom's sums are given as 999 where his cells come to 800, to show they are
// carried, not recomputed.
const answer: Hours = {
  timezone: "America/New_York",
  people: [ana, eva, tom],
  cells: [
    cell(ana, J, "2026-10-05", { hundredths: 200 }),
    cell(ana, K, "2026-10-05", { hundredths: 350, openSessions: 1 }),
    cell(tom, J, "2026-10-05", { hundredths: 800 }),
    cell(ana, J, "2026-10-06", {
      hundredths: 850,
      flags: ["offline", "corrected"],
      flaggedEntries: 2,
      askingEntries: 1,
    }),
    cell(tom, J, "2026-10-06", { openSessions: 1 }),
  ],
  workers: [
    {
      worker: ana,
      hundredths: 1400,
      openSessions: 1,
      flaggedEntries: 2,
      askingEntries: 1,
      days: [
        day("2026-10-05", 550, { openSessions: 1 }),
        day("2026-10-06", 850, {
          flags: ["offline", "corrected"],
          flaggedEntries: 2,
          askingEntries: 1,
        }),
      ],
    },
    {
      worker: tom,
      hundredths: 999,
      openSessions: 1,
      flaggedEntries: 0,
      askingEntries: 0,
      days: [day("2026-10-05", 999), day("2026-10-06", 0, { openSessions: 1 })],
    },
  ],
  days: [
    {
      workDate: "2026-10-05",
      hundredths: 1350,
      openSessions: 1,
      flaggedEntries: 0,
      askingEntries: 0,
    },
    {
      workDate: "2026-10-06",
      hundredths: 850,
      openSessions: 1,
      flaggedEntries: 2,
      askingEntries: 1,
    },
  ],
  totals: { hundredths: 2399, openSessions: 2, flaggedEntries: 2, askingEntries: 1 },
};

describe("a week of hours", () => {
  const week = weekOf("2026-10-07");
  const days = daysIn(week);

  it("is Monday to Sunday around a day", () => {
    expect(week).toEqual({ from: "2026-10-05", to: "2026-10-11" });
    expect(weekOf("2026-10-05")).toEqual(week);
    expect(weekOf("2026-10-11")).toEqual(week);
    expect(days).toHaveLength(7);
    expect(isWeek(week)).toBe(true);
    expect(isWeek({ from: "2026-10-05", to: "2026-10-10" })).toBe(false);
    expect(isWeek({ from: "2026-10-07", to: "2026-10-13" })).toBe(true);
  });

  it("puts each person's days in the week's columns, with the server's figures", () => {
    const rows = weekRows(answer, days, false);
    expect(rows.map((r) => [r.worker.name, r.hundredths])).toEqual([
      ["Ana", 1400],
      ["Eva", 0],
      ["Tom", 999],
    ]);
    expect(rows.map((r) => r.days.map((d) => d?.hundredths ?? null))).toEqual([
      [550, 850, null, null, null, null, null],
      [null, null, null, null, null, null, null],
      [999, 0, null, null, null, null, null],
    ]);
    // A day's flags are the server's, in its order.
    expect(rows[0]!.days[1]!.flags).toEqual(["offline", "corrected"]);
  });

  it("keeps the row of the one person asked for, and with the flagged alone only who has one", () => {
    const none: Hours = {
      ...answer,
      people: [eva],
      cells: [],
      workers: [],
      days: [],
      totals: { hundredths: 0, openSessions: 0, flaggedEntries: 0, askingEntries: 0 },
    };
    expect(weekRows(none, days, false)).toEqual([
      { worker: eva, hundredths: 0, days: days.map(() => null) },
    ]);
    expect(weekRows(none, days, true)).toEqual([]);
    const flagged: Hours = { ...answer, workers: [answer.workers[0]!] };
    expect(weekRows(flagged, days, true).map((r) => r.worker.name)).toEqual(["Ana"]);
  });

  it("opens a blank day up to the company's today, and no coming one", () => {
    const today = "2026-10-07";
    const opens = (over: { recorded?: boolean; day: string; flagged?: boolean }) =>
      opensDay({ recorded: false, today, flagged: false, ...over });
    expect(opens({ day: "2026-10-06" })).toBe(true);
    expect(opens({ day: today })).toBe(true);
    expect(opens({ day: "2026-10-08" })).toBe(false);
    // What is recorded opens whatever its day.
    expect(opens({ recorded: true, day: "2026-10-08" })).toBe(true);
    // With the flagged alone a blank day may hold hours with nothing flagged.
    expect(opens({ day: "2026-10-06", flagged: true })).toBe(false);
    expect(opens({ recorded: true, day: "2026-10-06", flagged: true })).toBe(true);
  });

  it("tells a day that was only sent later from one that asks for a look", () => {
    const flagged = (...flags: Cell["flags"]) => onlySentLater({ flags });
    expect(flagged("offline")).toBe(true);
    expect(flagged("offline", "location")).toBe(false);
    expect(flagged("offline", "corrected")).toBe(false);
    // The mark of a stretch asks as a flag does.
    expect(flagged("offline", "long_stretch")).toBe(false);
    expect(flagged("location")).toBe(false);
    expect(flagged()).toBe(false);
  });

  it("counts the days that were only sent later, each one person's", () => {
    // Ana's day was sent later and corrected: its cell has a mark already.
    expect(daysSentLater(answer)).toBe(0);
    const later = { flags: ["offline"] as Cell["flags"], flaggedEntries: 1 };
    const [first, second] = answer.workers;
    const sent: Hours = {
      ...answer,
      workers: [
        { ...first!, days: [day("2026-10-05", 550, later), first!.days[1]!] },
        // The same date is another day where it is another person's.
        { ...second!, days: [day("2026-10-05", 999, later), second!.days[1]!] },
      ],
    };
    expect(daysSentLater(sent)).toBe(2);
    // A clock still running is the day's own word: it was not only sent later.
    const running: Hours = {
      ...answer,
      workers: [
        { ...first!, days: [day("2026-10-05", 550, { ...later, openSessions: 1 })] },
      ],
    };
    expect(daysSentLater(running)).toBe(0);
  });

  it("closes with the server's sum of each day", () => {
    expect(weekTotals(answer, days).map((d) => d?.hundredths ?? null)).toEqual([
      1350,
      850,
      null,
      null,
      null,
      null,
      null,
    ]);
  });
});

describe("a longer range", () => {
  it("lists the cells with hours by person, then date and job", () => {
    expect(listRows(answer).map((c) => [c.worker.name, c.workDate, c.job.name])).toEqual([
      ["Ana", "2026-10-05", "Kitchen"],
      ["Ana", "2026-10-05", "Porch"],
      ["Ana", "2026-10-06", "Kitchen"],
      ["Tom", "2026-10-05", "Kitchen"],
    ]);
  });

  it("lists a marked day whatever its hours round to, as the payroll file does", () => {
    // Tom's break, begun as he clocked in and never ended, took the whole day.
    const taken = cell(tom, K, "2026-10-06", {
      flags: ["ended_on_break"],
      flaggedEntries: 1,
      askingEntries: 1,
    });
    const passed = cell(eva, J, "2026-10-06", {
      flags: ["location"],
      flaggedEntries: 1,
      askingEntries: 1,
    });
    expect(listRows({ ...answer, cells: [passed, taken] })).toEqual([taken]);
  });

  it("sets sessions still open apart, whether or not the cell has hours: left open before the company's today, or somebody at work", () => {
    const on = (today: string) => {
      const { left, now } = stillOpen(answer, today);
      return [left, now].map((cells) =>
        cells.map((c) => [c.worker.name, c.workDate, c.job.name]),
      );
    };
    const [ana, tom] = [
      ["Ana", "2026-10-05", "Porch"],
      ["Tom", "2026-10-06", "Kitchen"],
    ];
    expect(on("2026-10-06")).toEqual([[ana], [tom]]);
    expect(on("2026-10-07")).toEqual([[ana, tom], []]);
    expect(on("2026-10-05")).toEqual([[], [ana, tom]]);
  });

  it("calls a clock left open once its day is over, and not while it is the company's today", () => {
    const clock = { workDate: "2026-10-05" };
    expect(["2026-10-04", "2026-10-05"].map((today) => wasLeft(clock, today))).toEqual([
      false,
      false,
    ]);
    // The day after, and across the end of a month and of a year.
    expect(wasLeft(clock, "2026-10-06")).toBe(true);
    expect(wasLeft({ workDate: "2026-09-30" }, "2026-10-01")).toBe(true);
    expect(wasLeft({ workDate: "2026-12-31" }, "2027-01-01")).toBe(true);
  });
});

describe("the days that ask for a look", () => {
  // Three of them: Eva's Monday, then Ana's and Tom's Tuesday. Tom's Monday was only sent
  // later, and Ana's has a clock running.
  const marked = (flags: Cell["flags"]) => ({ flags, flaggedEntries: 1 });
  const theirs = (worker: Cell["worker"], days: Hours["workers"][number]["days"]) => ({
    worker,
    hundredths: 0,
    openSessions: 0,
    flaggedEntries: 0,
    askingEntries: 0,
    days,
  });
  const busy: Hours = {
    ...answer,
    workers: [
      theirs(ana, [
        day("2026-10-05", 0, { openSessions: 1 }),
        day("2026-10-06", 800, marked(["corrected"])),
      ]),
      theirs(eva, [day("2026-10-05", 800, marked(["offline", "location"]))]),
      theirs(tom, [
        day("2026-10-05", 800, marked(["offline"])),
        day("2026-10-06", 800, marked(["user_timed"])),
      ]),
    ],
  };
  const named = (d: { worker: { name: string }; day: { workDate: string } } | null) =>
    d === null ? null : `${d.worker.name} ${d.day.workDate.slice(8)}`;
  const around = (of: Hours, worker: { id: string }, on: string) => {
    const { at, before, after } = aroundDay(of, askingDays(of), worker.id, on);
    return [at, named(before), named(after)];
  };

  it("are in order of date, and on one date in the table's order of names", () => {
    expect(askingDays(busy).map(named)).toEqual(["Eva 05", "Ana 06", "Tom 06"]);
  });

  it("each have the one before and the one after, and nothing past the first and the last", () => {
    expect(around(busy, eva, "2026-10-05")).toEqual([0, null, "Ana 06"]);
    expect(around(busy, ana, "2026-10-06")).toEqual([1, "Eva 05", "Tom 06"]);
    expect(around(busy, tom, "2026-10-06")).toEqual([2, "Ana 06", null]);
  });

  it("are found from a day that is none of them, or no longer is", () => {
    // Between Eva's Monday and Tuesday; and before them all.
    expect(around(busy, tom, "2026-10-05")).toEqual([null, "Eva 05", "Ana 06"]);
    expect(around(busy, ana, "2026-10-05")).toEqual([null, null, "Eva 05"]);
    const settled = {
      ...busy,
      workers: busy.workers.map((w) =>
        w.worker === ana ? theirs(ana, [day("2026-10-06", 800)]) : w,
      ),
    };
    expect(around(settled, ana, "2026-10-06")).toEqual([null, "Eva 05", "Tom 06"]);
  });

  it("are one person's under their filter, and may be one or none", () => {
    // The server answers for that person alone.
    const only = (...workers: Hours["workers"]) => ({ ...busy, workers });
    expect(askingDays(only(busy.workers[2]!)).map(named)).toEqual(["Tom 06"]);
    expect(around(only(busy.workers[2]!), tom, "2026-10-06")).toEqual([0, null, null]);
    expect(askingDays(only())).toEqual([]);
    expect(around(only(), tom, "2026-10-06")).toEqual([null, null, null]);
  });
});

describe("a visit's hours", () => {
  const visit = (
    job: Cell["job"],
    accounting: "eligible" | "voided" = "eligible",
    complete = true,
  ) => ({ job: { ...job, status: "open" as const }, accounting, complete });
  const said = (one: ReturnType<typeof visit>, all: ReturnType<typeof visit>[]) =>
    visitHundredths(answer, ana.id, "2026-10-05", one, all);

  it("are the server's figure for its job that day", () => {
    const [kitchen, porch] = [visit(J), visit(K)];
    expect(said(kitchen, [kitchen, porch])).toBe(200);
    expect(said(porch, [kitchen, porch])).toBe(350);
  });

  it("are not said where the figure is of two visits, or the visit counts for none", () => {
    const [first, second] = [visit(J), visit(J)];
    expect(said(first, [first, second])).toBeNull();
    const [voided, running] = [visit(J, "voided"), visit(J, "eligible", false)];
    expect(said(voided, [voided, second])).toBeNull();
    expect(said(second, [voided, second])).toBe(200);
    expect(said(running, [running])).toBeNull();
  });
});

describe("a day on the schedule", () => {
  it("is that week, day and person, and this week is no week in the address", () => {
    expect(dayInSchedule(ana.id, "2026-10-06", "2026-10-07")).toBe(
      `/schedule?day=2026-10-06&who=${ana.id}`,
    );
    expect(dayInSchedule(ana.id, "2026-10-04", "2026-10-07")).toBe(
      `/schedule?week=2026-09-28&day=2026-10-04&who=${ana.id}`,
    );
  });
});

describe("the dates the address asks for", () => {
  const TODAY = "2026-10-07";
  const filters = (over: Partial<typeof HOURS_FILTERS> = {}) => ({
    ...HOURS_FILTERS,
    ...over,
  });

  it("is this week for the plain address, and last week by its name", () => {
    expect(rangeOf(filters(), TODAY)).toEqual({ from: "2026-10-05", to: "2026-10-11" });
    expect(rangeOf(filters({ range: "last" }), TODAY)).toEqual({
      from: "2026-09-28",
      to: "2026-10-04",
    });
    // A preset nobody made is the plain screen, not an error.
    expect(rangeOf(filters({ range: "someday" }), TODAY)).toEqual({
      from: "2026-10-05",
      to: "2026-10-11",
    });
  });

  it("is the dates named, up to the bound, and nothing for dates the server would refuse", () => {
    const dates = (from: string, to: string) =>
      rangeOf(filters({ range: "dates", from, to }), TODAY);
    const last = addDays("2026-10-01", MAX_RANGE_DAYS - 1);
    expect(dates("2026-10-01", last)).toEqual({ from: "2026-10-01", to: last });
    expect(dates("2026-10-01", "2026-10-01")).toEqual({
      from: "2026-10-01",
      to: "2026-10-01",
    });
    expect(dates("2026-10-01", addDays(last, 1))).toBeNull();
    expect(dates("2026-10-02", "2026-10-01")).toBeNull();
    expect(dates("", "2026-10-01")).toBeNull();
    expect(dates("2026-13-40", "2026-10-01")).toBeNull();
    expect(dates("yesterday", "today")).toBeNull();
  });

  it("goes a week back and a week on from a week, no further than this one", () => {
    const week = { from: "2026-10-05", to: "2026-10-11" };
    const last = { from: "2026-09-28", to: "2026-10-04" };
    const before = { from: "2026-09-21", to: "2026-09-27" };
    const [thisOne, lastOne] = [
      { range: "this", from: "", to: "" },
      { range: "last", from: "", to: "" },
    ];
    expect(stepWeek(week, "before", TODAY)).toEqual(lastOne);
    expect(stepWeek(last, "before", TODAY)).toEqual({ range: "dates", ...before });
    expect(stepWeek(before, "after", TODAY)).toEqual(lastOne);
    expect(stepWeek(last, "after", TODAY)).toEqual(thisOne);
    expect(stepWeek(week, "after", TODAY)).toBeNull();
    // A week still to come leads back, a week at a time. A pay week from a Wednesday goes on to today's.
    expect(stepWeek({ from: "2026-10-12", to: "2026-10-18" }, "before", TODAY)).toEqual(
      thisOne,
    );
    const later = { from: "2026-11-02", to: "2026-11-08" };
    expect(stepWeek(later, "before", TODAY)).toMatchObject({ from: "2026-10-26" });
    expect(stepWeek(later, "after", TODAY)).toBeNull();
    expect(stepWeek({ from: "2026-09-30", to: "2026-10-06" }, "after", TODAY)).toEqual({
      range: "dates",
      from: "2026-10-07",
      to: "2026-10-13",
    });
    const days = { from: "2026-10-05", to: "2026-10-12" };
    expect(stepWeek(days, "before", TODAY)).toBeNull();
    expect(stepWeek(days, "after", TODAY)).toBeNull();
  });

  it("survives a reload: the address written is the address read", () => {
    const chosen = filters({
      range: "dates",
      from: "2026-10-01",
      to: "2026-10-14",
      flagged: "1",
    });
    const query = writeFilters(HOURS_FILTERS, chosen);
    expect(query).toBe("?range=dates&from=2026-10-01&to=2026-10-14&flagged=1");
    expect(readFilters(HOURS_FILTERS, new URLSearchParams(query))).toEqual(chosen);
    // The plain screen is the plain address.
    expect(writeFilters(HOURS_FILTERS, filters())).toBe("");
    expect(readFilters(HOURS_FILTERS, new URLSearchParams(""))).toEqual(filters());
    // What the address holds that is no filter of this screen is not read.
    expect(readFilters(HOURS_FILTERS, new URLSearchParams("?who=x&range=last"))).toEqual(
      filters({ range: "last" }),
    );
  });
});

describe("what the missing hours' form opens with", () => {
  const planned = (
    id: string,
    worker: { id: string },
    job: { id: string },
    workDate: string,
    expectedStart: string,
    expectedEnd: string,
  ) => ({ id, worker, job, workDate, expectedStart, expectedEnd });
  const week = {
    shifts: [
      planned("2", ana, K, "2026-11-16", "13:00", "17:00"),
      planned("1", ana, J, "2026-11-16", "07:00", "11:30"),
      planned("3", tom, K, "2026-11-16", "08:00", "16:00"),
      planned("4", ana, K, "2026-11-17", "09:00", "15:00"),
    ],
  } as unknown as Parameters<typeof missingDraft>[0];
  const jobs = [J, K];

  it("is the person's shift of that day, the earliest of several, as the form writes a time", () => {
    expect(missingDraft(week, ana.id, "2026-11-16", jobs)).toEqual({
      jobId: J.id,
      start: "2026-11-16T07:00",
      end: "2026-11-16T11:30",
    });
    expect(missingDraft(week, tom.id, "2026-11-16", jobs)).toMatchObject({ jobId: K.id });
  });

  it("stands beside a visit too: its job's shift, else the day's others, else none", () => {
    const week = {
      shifts: [
        planned("s1", ana, K, "2026-10-05", "13:00", "17:00"),
        planned("s2", ana, J, "2026-10-05", "07:00", "11:30"),
        planned("s3", tom, J, "2026-10-05", "06:00", "14:00"),
      ],
    } as unknown as Parameters<typeof plannedFor>[0];
    const ids = (jobId: string | null, day = "2026-10-05") =>
      plannedFor(week, ana.id, day, jobId)?.map((s) => s.id);
    expect(ids(K.id)).toEqual(["s1"]);
    expect(ids("another")).toEqual(["s2", "s1"]);
    expect(ids(null)).toEqual(["s2", "s1"]);
    expect(ids(J.id, "2026-10-06")).toEqual([]);
    expect(plannedFor(undefined, ana.id, "2026-10-05", J.id)).toBeNull();
  });

  it("is nothing with no shift of theirs that day, or the week not read", () => {
    expect(missingDraft(week, tom.id, "2026-11-17", jobs)).toBe(null);
    expect(missingDraft(undefined, ana.id, "2026-11-16", jobs)).toBe(null);
  });

  it("says it was filled in from the shift only when it was", () => {
    const shift = missingDraft(week, ana.id, "2026-11-16", jobs);
    const empty = { jobId: "", start: "", end: "" };
    // Opened with the schedule read.
    const filled = missingForm(null, shift);
    expect(filled).toEqual({ draft: shift, filled: true, touched: false });
    // Opened before the schedule was read: empty, and filled when it comes.
    const early = missingForm(null, null);
    expect(early).toEqual({ draft: empty, filled: false, touched: false });
    expect(missingForm(early, shift)).toEqual(filled);
    // What the admin has typed stays, and nothing is claimed of it.
    const typed = { draft: { ...empty, jobId: K.id }, filled: false, touched: true };
    expect(missingForm(typed, shift)).toBe(typed);
    // The same again changes nothing.
    expect(missingForm(filled, missingDraft(week, ana.id, "2026-11-16", jobs))).toBe(
      filled,
    );
    expect(missingForm(filled, null)).toBe(filled);
  });

  it("keeps the hours and leaves the job to choose when the form cannot name that job", () => {
    expect(missingDraft(week, ana.id, "2026-11-16", [K])).toEqual({
      jobId: "",
      start: "2026-11-16T07:00",
      end: "2026-11-16T11:30",
    });
  });
});

describe("the hours as a file", () => {
  it("starts with the mark that tells Excel its names are UTF-8", async () => {
    const bytes = new Uint8Array(await csvFile("Zoë\r\n").arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toBe("Zoë\r\n");
  });
});
