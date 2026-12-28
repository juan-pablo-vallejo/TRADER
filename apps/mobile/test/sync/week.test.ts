// What Week works out (src/sync/week.ts): hours by day with each session's flags, and the
// scheduled days from today on.
import type { PullOutput } from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import type { OutboxRecord } from "../../src/sync/types";
import { duration } from "../../src/format";
import {
  hoursByDay,
  hoursByWeek,
  nextShift,
  shiftDays,
  shiftsAhead,
  tomorrowShift,
} from "../../src/sync/week";

const ME = "01900000-0000-7000-8000-000000000001";
const J = "01900000-0000-7000-8000-00000000000a";
const K = "01900000-0000-7000-8000-00000000000b";
const id = (n: number) => `01900000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const at = (day: string, time: string) => new Date(`${day}T${time}:00-05:00`);
const HOUR = 3_600_000;
const NOON = at("2026-11-17", "12:00").getTime();

const snapshot = (over: Partial<PullOutput> = {}): PullOutput => ({
  serverNow: at("2026-11-17", "12:00"),
  me: { id: ME, role: "worker", name: "Luis" },
  company: { name: "Co", timezone: "America/New_York", phone: null },
  scheduleEnforced: false,
  locationStamps: true,
  arrivalOffer: false,
  shifts: [],
  jobs: [],
  sessions: [],
  events: [],
  ...over,
});
const session = (
  n: number,
  jobId: string,
  day: string,
  start: string,
  end: string | null,
  o: Partial<PullOutput["sessions"][number]> = {},
): PullOutput["sessions"][number] => ({
  rootEventId: id(n),
  jobId,
  workDate: day,
  startedAt: at(day, start),
  endedAt: end === null ? null : at(day, end),
  state: end === null ? "working" : "ended",
  workedMs: end === null ? 0 : at(day, end).getTime() - at(day, start).getTime(),
  breakMs: 0,
  voided: false,
  ...o,
});
const event = (
  n: number,
  jobId: string,
  day: string,
  time: string,
  flags: PullOutput["events"][number]["flags"],
): PullOutput["events"][number] => ({
  id: id(n),
  type: "started",
  jobId,
  clientTimestamp: at(day, time),
  serverTimestamp: at(day, time),
  clockSkewed: false,
  correctsEventId: null,
  voidsEventId: null,
  flags,
});
const shift = (
  n: number,
  day: string,
  start: string,
  end: string,
): PullOutput["shifts"][number] => ({
  id: id(n),
  workDate: day,
  start,
  end,
  job: { id: J, name: "Elm St", address: null, notes: null, place: null },
  locked: false,
});

describe("hours by day", () => {
  it("groups sessions under their day, newest day first, with the day's total", () => {
    const data = snapshot({
      sessions: [
        session(3, J, "2026-11-17", "07:00", "11:00"),
        session(1, J, "2026-11-16", "07:00", "12:00"),
        session(2, K, "2026-11-16", "13:00", "16:00"),
      ],
    });
    const days = hoursByDay(data, [], NOON);
    expect(days.map((d) => [d.day, d.workedMs / HOUR])).toEqual([
      ["2026-11-17", 4],
      ["2026-11-16", 8],
    ]);
    // A day's sessions in the order they began.
    expect(days[1]!.sessions.map((s) => s.session.jobId)).toEqual([J, K]);
  });

  it("leaves out a session the office voided, and its hours", () => {
    const data = snapshot({
      sessions: [
        session(1, J, "2026-11-16", "07:00", "12:00"),
        session(2, K, "2026-11-16", "13:00", "16:00", { voided: true }),
      ],
    });
    expect(hoursByDay(data, [], NOON)).toMatchObject([
      { workedMs: 5 * HOUR, sessions: [{}] },
    ]);
    expect(hoursByDay(snapshot(), [], NOON)).toEqual([]);
  });

  it("names each session's flags once, in one order, from its own entries only", () => {
    const data = snapshot({
      sessions: [
        session(1, J, "2026-11-16", "07:00", "12:00"),
        session(2, K, "2026-11-16", "13:00", "16:00"),
        session(3, J, "2026-11-17", "07:00", null),
      ],
      events: [
        event(1, J, "2026-11-16", "07:00", ["unscheduled", "offline"]),
        event(4, J, "2026-11-16", "12:00", ["offline", "location"]),
        // Another job's entry in the same hours is not this session's.
        event(5, K, "2026-11-16", "09:00", ["clock_skewed"]),
        event(2, K, "2026-11-16", "13:00", []),
        // An open session takes every entry after its clock-in.
        event(3, J, "2026-11-17", "07:00", []),
        event(6, J, "2026-11-17", "09:30", ["corrected", "user_timed"]),
      ],
    });
    const [tuesday, monday] = hoursByDay(data, [], NOON);
    expect(monday!.sessions.map((s) => s.flags)).toEqual([
      ["offline", "location", "unscheduled"],
      [],
    ]);
    expect(tuesday!.sessions.map((s) => s.flags)).toEqual([["corrected", "user_timed"]]);
  });
});

describe("hours by day, the running clock counted", () => {
  const record = (
    n: number,
    type: OutboxRecord["payload"]["type"],
    time: string,
  ): OutboxRecord => ({
    id: id(n),
    ownerId: ME,
    kind: "labor_event",
    schemaVersion: 1,
    payload: {
      workerId: ME,
      jobId: J,
      type,
      clientTimestamp: at("2026-11-17", time),
      location: null,
      timeSetByUser: false,
      capturedOffline: true,
    },
    standing: "pending",
    syncingSince: null,
    code: null,
    refusedAt: null,
    flags: [],
  });

  it("counts an open session after a pull up to now", () => {
    const data = snapshot({
      // The server's fold: an open session holds its closed intervals only.
      sessions: [session(1, J, "2026-11-17", "07:00", null)],
      events: [event(1, J, "2026-11-17", "07:00", [])],
    });
    const [today] = hoursByDay(data, [], NOON);
    expect(today!.workedMs).toBe(5 * HOUR);
    expect(today!.sessions[0]!.session).toMatchObject({
      workedMs: 5 * HOUR,
      endedAt: null,
    });
  });

  it("shows an offline start, break and end as a session of its day", () => {
    const records = [
      record(1, "started", "07:00"),
      record(2, "paused", "09:00"),
      record(3, "resumed", "09:30"),
      record(4, "ended", "11:30"),
    ];
    const [today] = hoursByDay(snapshot(), records, NOON);
    expect(today).toMatchObject({ day: "2026-11-17", workedMs: 4 * HOUR });
    expect(today!.sessions[0]!.session).toMatchObject({
      jobId: J,
      state: "ended",
      workedMs: 4 * HOUR,
      breakMs: HOUR / 2,
    });
  });
});

describe("hours by week", () => {
  // An instant of New York's winter, and a session between two of them.
  const span = (n: number, jobId: string, from: Date, to: Date, workDate: string) =>
    session(n, jobId, workDate, "00:00", "00:01", {
      startedAt: from,
      endedAt: to,
      workedMs: to.getTime() - from.getTime(),
    });
  const minutes = (said: string) => {
    const [, h, m] = /^(\d+) h (\d+) min$/.exec(said.replace(/\u00a0/g, " "))!;
    return Number(h) * 60 + Number(m);
  };

  it("runs Monday to Sunday, the newest first, a day's jobs in the order they began", () => {
    const data = snapshot({
      sessions: [
        session(1, J, "2026-11-13", "07:00", "15:00"),
        session(2, J, "2026-11-16", "07:00", "09:00"),
        session(3, K, "2026-11-16", "09:00", "12:00"),
        session(4, J, "2026-11-16", "13:00", "14:00"),
      ],
      events: [
        event(2, J, "2026-11-16", "07:00", ["offline"]),
        event(4, J, "2026-11-16", "13:00", ["offline", "unscheduled"]),
      ],
    });
    expect(hoursByWeek(data, [], NOON)).toEqual([
      {
        from: "2026-11-16",
        to: "2026-11-22",
        totalMs: 6 * HOUR,
        days: [
          {
            day: "2026-11-16",
            workedMs: 6 * HOUR,
            jobs: [
              { jobId: J, workedMs: 3 * HOUR, open: false },
              { jobId: K, workedMs: 3 * HOUR, open: false },
            ],
            flags: ["offline", "unscheduled"],
          },
        ],
      },
      {
        from: "2026-11-09",
        to: "2026-11-15",
        totalMs: 8 * HOUR,
        days: [
          {
            day: "2026-11-13",
            workedMs: 8 * HOUR,
            jobs: [{ jobId: J, workedMs: 8 * HOUR, open: false }],
            flags: [],
          },
        ],
      },
    ]);
    expect(hoursByWeek(snapshot(), [], NOON)).toEqual([]);
  });

  // The failure: seconds the days do not show added up to a minute nobody could find.
  it("totals the figures its days show", () => {
    const long = 2 * HOUR + 50_000;
    const data = snapshot({
      sessions: ["2026-11-09", "2026-11-10", "2026-11-11"].map((day, n) =>
        session(n + 1, J, day, "07:00", "09:01", { workedMs: long }),
      ),
    });
    const [week] = hoursByWeek(data, [], NOON);
    const shown = week!.days.reduce((sum, d) => sum + minutes(duration(d.workedMs)), 0);
    expect(minutes(duration(week!.totalMs!))).toBe(shown);
    expect(shown).toBe(6 * 60);
  });

  // Whichever weekday the phone last pulled on, the pull goes back fourteen days.
  it.each([
    ["Monday", "2026-11-16", "2026-11-03", "2026-11-08"],
    ["Tuesday", "2026-11-17", "2026-11-04", "2026-11-08"],
    ["Wednesday", "2026-11-18", "2026-11-05", "2026-11-08"],
    ["Thursday", "2026-11-19", "2026-11-06", "2026-11-08"],
    ["Friday", "2026-11-20", "2026-11-07", "2026-11-08"],
    ["Saturday", "2026-11-21", "2026-11-08", "2026-11-08"],
    ["Sunday", "2026-11-22", "2026-11-09", null],
  ])("has no total for a week the pull cuts, pulled on a %s", (_, day, first, sunday) => {
    const data = snapshot({
      serverNow: at(day, "12:00"),
      sessions: [
        session(1, J, first, "07:00", "09:00"),
        session(2, J, "2026-11-11", "07:00", "09:00"),
      ],
    });
    const weeks = hoursByWeek(data, [], at(day, "12:00").getTime()).map(
      ({ from, to, totalMs }) => ({ from, to, totalMs }),
    );
    const whole = { from: "2026-11-09", to: "2026-11-15" };
    expect(weeks).toEqual(
      sunday === null
        ? [{ ...whole, totalMs: 4 * HOUR }]
        : [
            { ...whole, totalMs: 2 * HOUR },
            { from: first, to: sunday, totalMs: null },
          ],
    );
  });

  it("keeps a session across midnight, and across Sunday, whole on the day it began", () => {
    const late = span(
      1,
      J,
      at("2026-11-11", "22:00"),
      at("2026-11-12", "02:00"),
      "2026-11-11",
    );
    const sunday = span(
      2,
      J,
      at("2026-11-15", "22:00"),
      at("2026-11-16", "03:00"),
      "2026-11-15",
    );
    const weeks = hoursByWeek(snapshot({ sessions: [late, sunday] }), [], NOON);
    expect(weeks).toMatchObject([
      {
        from: "2026-11-09",
        totalMs: 9 * HOUR,
        days: [
          { day: "2026-11-15", workedMs: 5 * HOUR },
          { day: "2026-11-11", workedMs: 4 * HOUR },
        ],
      },
    ]);
  });

  it("counts the running clock and says which job it is on, however old its day", () => {
    const today = snapshot({
      sessions: [session(1, J, "2026-11-17", "07:00", null)],
      events: [event(1, J, "2026-11-17", "07:00", [])],
    });
    expect(hoursByWeek(today, [], NOON)).toMatchObject([
      { totalMs: 5 * HOUR, days: [{ jobs: [{ jobId: J, open: true }] }] },
    ]);
    // Left open before the days the pull has: its week is known in part, from that day.
    const old = snapshot({
      sessions: [session(1, J, "2026-11-02", "07:00", null)],
      events: [event(1, J, "2026-11-02", "07:00", [])],
    });
    expect(hoursByWeek(old, [], NOON)).toMatchObject([
      { from: "2026-11-02", to: "2026-11-08", totalMs: null },
    ]);
  });
});

describe("the scheduled days", () => {
  it("start today, in date order, each day's shifts in time order", () => {
    const data = snapshot({
      shifts: [
        shift(4, "2026-11-18", "07:00", "15:30"),
        shift(2, "2026-11-17", "12:30", "15:30"),
        shift(1, "2026-11-17", "07:00", "11:30"),
        shift(3, "2026-11-16", "07:00", "15:30"),
      ],
    });
    const days = shiftDays(data, "2026-11-17");
    expect(days.map((d) => d.day)).toEqual(["2026-11-17", "2026-11-18"]);
    expect(days[0]!.shifts.map((s) => s.start)).toEqual(["07:00", "12:30"]);
    expect(shiftDays(snapshot(), "2026-11-17")).toEqual([]);
  });
});

describe("the next shift", () => {
  const data = snapshot({
    shifts: [
      shift(4, "2026-11-18", "07:00", "15:30"),
      shift(2, "2026-11-17", "12:30", "15:30"),
      shift(1, "2026-11-17", "07:00", "11:30"),
      shift(3, "2026-11-16", "07:00", "15:30"),
    ],
  });
  const next = (day: string, minute: string) => nextShift(data, { day, minute })?.id;

  it("is today's first that has not started: one under way is not next", () => {
    expect(next("2026-11-17", "06:00")).toBe(id(1));
    // At its own start it has started.
    expect(next("2026-11-17", "07:00")).toBe(id(2));
    expect(next("2026-11-17", "09:00")).toBe(id(2));
    expect(next("2026-11-17", "12:29")).toBe(id(2));
  });

  it("is the first of a later day once today's have started, and none when nothing is ahead", () => {
    expect(next("2026-11-17", "12:30")).toBe(id(4));
    expect(next("2026-11-18", "07:00")).toBeUndefined();
    expect(next("2026-11-18", "15:30")).toBeUndefined();
    expect(nextShift(snapshot(), { day: "2026-11-17", minute: "06:00" })).toBeNull();
  });
});

describe("the shifts ahead, as Week's band and card name them", () => {
  const data = snapshot({
    shifts: [
      shift(4, "2026-11-18", "07:00", "15:30"),
      shift(2, "2026-11-17", "12:30", "15:30"),
      shift(1, "2026-11-17", "07:00", "11:30"),
    ],
  });
  const ahead = (minute: string, day = "2026-11-17") =>
    shiftsAhead(data, { day, minute }).map((s) => s.id);

  it("begin with today's while it is ahead or under way, unlike the next shift", () => {
    expect(ahead("06:00")).toEqual([id(1), id(2), id(4)]);
    expect(ahead("07:00")).toEqual([id(1), id(2), id(4)]);
    expect(ahead("11:29")).toEqual([id(1), id(2), id(4)]);
    expect(nextShift(data, { day: "2026-11-17", minute: "11:29" })?.id).toBe(id(2));
  });

  it("go on to today's second one, then tomorrow's, and end with none", () => {
    // At its own end it is over.
    expect(ahead("11:30")).toEqual([id(2), id(4)]);
    expect(ahead("15:30")).toEqual([id(4)]);
    expect(ahead("15:30", "2026-11-18")).toEqual([]);
    expect(shiftsAhead(snapshot(), { day: "2026-11-17", minute: "06:00" })).toEqual([]);
  });
});

describe("tomorrow's shift on Today", () => {
  const today = "2026-11-17";
  const shown = (
    shifts: PullOutput["shifts"],
    minute: string,
    { day = today, clockOff = true } = {},
  ) => tomorrowShift(snapshot({ shifts }), { day, minute }, clockOff)?.id;
  const one = shift(1, today, "07:00", "11:00");
  const next = shift(2, "2026-11-18", "07:00", "15:30");

  it("is shown with none today, and once today's last is over", () => {
    expect(shown([next], "09:00")).toBe(id(2));
    expect(shown([one, next], "11:00")).toBe(id(2));
    // The first of tomorrow's, whatever order the pull gives them in.
    const late = shift(3, "2026-11-18", "16:00", "18:00");
    expect(shown([late, next], "09:00")).toBe(id(2));
    // Over the end of a month.
    expect(
      shown([shift(4, "2026-12-01", "07:00", "15:30")], "09:00", { day: "2026-11-30" }),
    ).toBe(id(4));
  });

  it("is not shown while one of today's is ahead or under way", () => {
    for (const minute of ["05:00", "06:50", "07:00", "10:59"])
      expect(shown([one, next], minute)).toBeUndefined();
  });

  it("is not shown on the clock, nor when the next one is later than tomorrow", () => {
    expect(shown([next], "09:00", { clockOff: false })).toBeUndefined();
    expect(shown([shift(5, "2026-11-19", "07:00", "15:30")], "09:00")).toBeUndefined();
    expect(shown([], "09:00")).toBeUndefined();
  });
});
