// A worker's office, read from their pull as their phone reads it (worker-view.ts): the
// clock as it stands, the job and shift Today shows, the day's hours with the running clock
// counted, and Week's shifts from today on, its hours by day with their flags, and by calendar
// week with a sum only for a week the pull holds whole. The phone's
// own rules (apps/mobile src/sync today.ts, week.ts, clock.ts) are the model; these hold
// the office to the same answers with no entries waiting on a phone.
import { ENTRY_FLAGS, type PullOutput } from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import { EARLY_CASES } from "../../../packages/api/test/shifts/early-cases";
import {
  clockOf,
  flagTone,
  hoursByDay,
  hoursByWeek,
  liveSessions,
  shiftDays,
  todayOf,
} from "../src/app/(office)/week/worker-view";

const id = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const ZONE = "America/New_York";
// Tuesday 17 November 2026, noon in New York.
const NOON = Date.parse("2026-11-17T17:00:00Z");
const at = (iso: string) => new Date(iso);

const job = (n: number, name: string) => ({
  id: id(n),
  name,
  address: n === 1 ? "12 Elm St, Providence" : null,
  notes: n === 1 ? "Gate code 4411" : null,
  place: null,
});
const ELM = job(1, "Elm house");
const OAK = job(2, "Oak school");

const shift = (n: number, day: string, start: string, end: string, j = ELM) => ({
  id: id(100 + n),
  workDate: day,
  start,
  end,
  job: j,
  locked: false,
});

type Session = PullOutput["sessions"][number];
const session = (over: Partial<Session> & Pick<Session, "rootEventId">): Session => ({
  jobId: ELM.id,
  workDate: "2026-11-17",
  startedAt: at("2026-11-17T12:00:00Z"),
  endedAt: null,
  state: "working",
  workedMs: 0,
  breakMs: 0,
  voided: false,
  ...over,
});

type Event = PullOutput["events"][number];
const event = (
  n: number,
  type: Event["type"],
  iso: string,
  over: Partial<Event> = {},
): Event => ({
  id: id(n),
  type,
  jobId: ELM.id,
  clientTimestamp: at(iso),
  serverTimestamp: at(iso),
  clockSkewed: false,
  correctsEventId: null,
  voidsEventId: null,
  flags: [],
  ...over,
});

const pull = (over: Partial<PullOutput> = {}): PullOutput => ({
  serverNow: new Date(NOON),
  me: { id: id(50), role: "worker", name: "Luis Herrera" },
  company: { name: "D'Sierra Painting", timezone: ZONE, phone: "+14015550100" },
  scheduleEnforced: true,
  locationStamps: true,
  arrivalOffer: false,
  shifts: [],
  jobs: [
    { ...ELM, status: "open" },
    { ...OAK, status: "open" },
  ],
  sessions: [],
  events: [],
  ...over,
});

describe("the clock as the pull shows it", () => {
  it("is off with no open session", () => {
    expect(clockOf(pull())).toEqual({ status: "off" });
    const closed = session({
      rootEventId: id(1),
      endedAt: at("2026-11-17T13:00:00Z"),
      state: "ended",
    });
    expect(clockOf(pull({ sessions: [closed] }))).toEqual({ status: "off" });
  });

  it("is on the clock or on a break, on the open session's job, since its clock-in", () => {
    const open = session({ rootEventId: id(1), jobId: OAK.id, state: "paused" });
    expect(clockOf(pull({ sessions: [open] }))).toEqual({
      status: "paused",
      jobId: OAK.id,
      since: open.startedAt,
    });
  });
});

describe("the open session's hours", () => {
  it("counts the running clock to now, breaks left out", () => {
    const open = session({ rootEventId: id(1) });
    const data = pull({
      sessions: [open],
      events: [
        event(1, "started", "2026-11-17T12:00:00Z"),
        event(2, "paused", "2026-11-17T14:00:00Z"),
        event(3, "resumed", "2026-11-17T14:30:00Z"),
      ],
    });
    const [live] = liveSessions(data, NOON);
    // 12:00 to 14:00, then 14:30 to 17:00: four and a half hours, half an hour's break.
    expect(live).toMatchObject({ workedMs: 4.5 * 3_600_000, breakMs: 1_800_000 });
    expect(live?.state).toBe("working");
  });

  it("leaves out a break the office replaced, and counts a voided session as nothing", () => {
    const open = session({ rootEventId: id(1) });
    const replaced = pull({
      sessions: [open],
      events: [
        event(1, "started", "2026-11-17T12:00:00Z"),
        event(2, "paused", "2026-11-17T14:00:00Z"),
        event(4, "paused", "2026-11-17T16:00:00Z", { correctsEventId: id(2) }),
      ],
    });
    expect(liveSessions(replaced, NOON)[0]?.workedMs).toBe(4 * 3_600_000);
    const voided = pull({ sessions: [{ ...open, voided: true }] });
    expect(liveSessions(voided, NOON)[0]?.workedMs).toBe(0);
  });
});

describe("Today", () => {
  it("shows the job the clock is on, with the hours worked today", () => {
    const closed = session({
      rootEventId: id(1),
      startedAt: at("2026-11-17T11:00:00Z"),
      endedAt: at("2026-11-17T12:00:00Z"),
      state: "ended",
      workedMs: 3_600_000,
    });
    const open = session({
      rootEventId: id(2),
      jobId: OAK.id,
      startedAt: at("2026-11-17T16:00:00Z"),
    });
    const data = pull({
      sessions: [closed, open],
      shifts: [shift(1, "2026-11-17", "07:00", "15:30")],
      events: [event(5, "started", "2026-11-17T16:00:00Z", { jobId: OAK.id })],
    });
    const today = todayOf(data, NOON);
    expect(today.day).toBe("2026-11-17");
    expect(today.card?.job.id).toBe(OAK.id);
    // The clock is on another job than the shift's: no shift hours on its card.
    expect(today.card?.shift).toBeNull();
    expect(today.workedMs).toBe(2 * 3_600_000);
    expect(today.earlier).toBe(false);
    expect(today.line).toBeNull();
  });

  it("off the clock, shows the shift on now, or the next one today", () => {
    const now = shift(1, "2026-11-17", "07:00", "15:30");
    const later = shift(2, "2026-11-17", "14:00", "18:00", OAK);
    expect(todayOf(pull({ shifts: [now] }), NOON).card).toEqual({ job: ELM, shift: now });
    const next = todayOf(pull({ shifts: [later] }), NOON);
    expect(next.card).toEqual({ job: OAK, shift: later });
    expect(next.line).toEqual({ kind: "later", start: "14:00" });
  });

  // The table the server's and the phone's suites run too (early-cases.ts). Each minute is
  // read in its last second: a clock-in is judged by the minute it falls in.
  for (const { name, shifts, expected } of EARLY_CASES) {
    it(`shows the shift the server admits a clock-in on, on ${name}`, () => {
      const data = pull({
        shifts: shifts.map((s) => ({
          ...shift(0, "2026-11-17", s.start, s.end),
          id: s.id,
        })),
      });
      const shown = expected.map(({ minute }) => {
        const { card, line } = todayOf(data, Date.parse(`2026-11-17T${minute}:59-05:00`));
        return {
          minute,
          on: line === null ? (card?.shift?.id ?? null) : null,
          next: line?.kind === "later" ? line.start : null,
        };
      });
      expect(shown).toEqual(expected);
    });
  }

  it("says when there is no shift today, or none left", () => {
    expect(todayOf(pull(), NOON)).toMatchObject({ card: null, line: { kind: "none" } });
    // Tomorrow's shift is Week's, not Today's.
    const tomorrow = shift(1, "2026-11-18", "07:00", "15:30");
    expect(todayOf(pull({ shifts: [tomorrow] }), NOON).line).toEqual({ kind: "none" });
    const over = shift(2, "2026-11-17", "06:00", "10:00");
    expect(todayOf(pull({ shifts: [over] }), NOON)).toMatchObject({
      card: null,
      line: { kind: "over" },
    });
  });

  it("says a session left open from an earlier day", () => {
    const open = session({
      rootEventId: id(1),
      workDate: "2026-11-16",
      startedAt: at("2026-11-16T12:00:00Z"),
    });
    const today = todayOf(pull({ sessions: [open] }), NOON);
    expect(today.earlier).toBe(true);
    expect(today.card?.job.id).toBe(ELM.id);
    // Its hours are the day it began on.
    expect(today.workedMs).toBe(0);
  });
});

describe("Week", () => {
  it("lists the shifts from today on, by day, each day's in time order", () => {
    const data = pull({
      shifts: [
        shift(1, "2026-11-18", "13:00", "17:00", OAK),
        shift(2, "2026-11-16", "07:00", "15:30"),
        shift(3, "2026-11-18", "07:00", "11:00"),
        shift(4, "2026-11-17", "07:00", "15:30"),
      ],
    });
    expect(
      shiftDays(data, "2026-11-17").map((d) => [d.day, d.shifts.map((s) => s.start)]),
    ).toEqual([
      ["2026-11-17", ["07:00"]],
      ["2026-11-18", ["07:00", "13:00"]],
    ]);
    expect(shiftDays(pull(), "2026-11-17")).toEqual([]);
  });

  it("gives the hours by day, newest first, each session with its flags in order", () => {
    const monday = session({
      rootEventId: id(1),
      workDate: "2026-11-16",
      startedAt: at("2026-11-16T12:00:00Z"),
      endedAt: at("2026-11-16T20:00:00Z"),
      state: "ended",
      workedMs: 8 * 3_600_000,
    });
    const voided = session({
      rootEventId: id(2),
      workDate: "2026-11-16",
      startedAt: at("2026-11-16T21:00:00Z"),
      endedAt: at("2026-11-16T22:00:00Z"),
      state: "ended",
      workedMs: 3_600_000,
      voided: true,
    });
    const data = pull({
      sessions: [voided, monday],
      events: [
        event(1, "started", "2026-11-16T12:00:00Z", {
          flags: ["unscheduled", "offline"],
        }),
        event(2, "ended", "2026-11-16T20:00:00Z", { flags: ["offline", "location"] }),
        // Another job's entry inside the same hours is not this session's.
        event(3, "started", "2026-11-16T13:00:00Z", {
          jobId: OAK.id,
          flags: ["user_timed"],
        }),
      ],
    });
    const days = hoursByDay(data, NOON);
    expect(days).toHaveLength(1);
    expect(days[0]).toMatchObject({ day: "2026-11-16", workedMs: 8 * 3_600_000 });
    expect(days[0]?.sessions.map((s) => [s.session.rootEventId, s.flags])).toEqual([
      [id(1), ["offline", "location", "unscheduled"]],
    ]);
    expect(hoursByDay(pull(), NOON)).toEqual([]);
  });

  const HOUR = 3_600_000;
  const worked = (n: number, day: string, over: Partial<Session> = {}) =>
    session({
      rootEventId: id(n),
      workDate: day,
      startedAt: at(`${day}T14:00:00Z`),
      endedAt: at(`${day}T16:00:00Z`),
      state: "ended",
      workedMs: 2 * HOUR,
      ...over,
    });
  const weeksOf = (serverNow: string, sessions: Session[]) =>
    hoursByWeek(pull({ serverNow: at(serverNow), sessions }), Date.parse(serverNow)).map(
      ({ from, to, workedMs, days }) => [from, to, workedMs, days.map((d) => d.day)],
    );

  // Whichever weekday it is, the pull goes back fourteen days, today among them.
  it.each([
    ["Monday", "2026-11-16", "2026-11-03"],
    ["Tuesday", "2026-11-17", "2026-11-04"],
    ["Wednesday", "2026-11-18", "2026-11-05"],
    ["Thursday", "2026-11-19", "2026-11-06"],
    ["Friday", "2026-11-20", "2026-11-07"],
    ["Saturday", "2026-11-21", "2026-11-08"],
  ])("has no sum for the week the pull begins inside, on a %s", (_, today, first) => {
    const sessions = [worked(1, first), worked(2, "2026-11-11"), worked(3, today)];
    expect(weeksOf(`${today}T17:00:00Z`, sessions)).toEqual([
      ["2026-11-16", "2026-11-22", 2 * HOUR, [today]],
      ["2026-11-09", "2026-11-15", 2 * HOUR, ["2026-11-11"]],
      [first, "2026-11-08", null, [first]],
    ]);
  });

  it("has a sum for both weeks on a Sunday, when the pull begins on a Monday", () => {
    const sessions = [worked(1, "2026-11-09"), worked(2, "2026-11-22")];
    expect(weeksOf("2026-11-22T17:00:00Z", sessions)).toEqual([
      ["2026-11-16", "2026-11-22", 2 * HOUR, ["2026-11-22"]],
      ["2026-11-09", "2026-11-15", 2 * HOUR, ["2026-11-09"]],
    ]);
  });

  it("reads the day the pull was made in the company's zone", () => {
    // Monday already in London, Sunday evening still in New York.
    const [week] = weeksOf("2026-11-23T02:00:00Z", [worked(1, "2026-11-09")]);
    expect(week).toEqual(["2026-11-09", "2026-11-15", 2 * HOUR, ["2026-11-09"]]);
  });

  it("keeps a week across a month and across a year in one", () => {
    expect(
      weeksOf("2026-12-06T17:00:00Z", [worked(1, "2026-11-30"), worked(2, "2026-12-01")]),
    ).toEqual([["2026-11-30", "2026-12-06", 4 * HOUR, ["2026-12-01", "2026-11-30"]]]);
    expect(
      weeksOf("2027-01-03T17:00:00Z", [worked(1, "2026-12-31"), worked(2, "2027-01-01")]),
    ).toEqual([["2026-12-28", "2027-01-03", 4 * HOUR, ["2027-01-01", "2026-12-31"]]]);
  });

  it("adds up the minutes the days show, the running clock with them, a voided entry not", () => {
    // Two entries of 2 h 00 min 40 s are a day of 4 h 01 min.
    const odd = 2 * HOUR + 40_000;
    const sessions = [
      worked(1, "2026-11-16", { workedMs: odd }),
      worked(2, "2026-11-16", { workedMs: odd }),
      worked(3, "2026-11-16", { workedMs: HOUR, voided: true }),
      // On the clock since seven, five hours by noon.
      session({ rootEventId: id(4) }),
    ];
    const [week] = hoursByWeek(pull({ sessions }), NOON);
    expect(week?.workedMs).toBe(4 * HOUR + 60_000 + 5 * HOUR);
    expect(week?.days.map((d) => [d.day, d.workedMs, d.sessions.length])).toEqual([
      ["2026-11-17", 5 * HOUR, 1],
      ["2026-11-16", 2 * odd, 2],
    ]);
  });

  it("begins the span of a clock left on before the pull's days on its own day, with no sum", () => {
    const left = session({
      rootEventId: id(1),
      workDate: "2026-10-28",
      startedAt: at("2026-10-28T11:00:00Z"),
    });
    expect(hoursByWeek(pull({ sessions: [left] }), NOON)).toMatchObject([
      { from: "2026-10-28", to: "2026-11-01", workedMs: null },
    ]);
    expect(hoursByWeek(pull(), NOON)).toEqual([]);
  });

  it("says in the quiet tone what was only sent later, and every other flag in attention's", () => {
    expect(ENTRY_FLAGS.map((flag) => [flag, flagTone(flag)])).toEqual([
      ["offline", "neutral"],
      ["corrected", "attention"],
      ["user_timed", "attention"],
      ["location", "attention"],
      ["clock_skewed", "attention"],
      ["unscheduled", "attention"],
    ]);
  });
});
